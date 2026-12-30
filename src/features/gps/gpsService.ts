import { useToastStore } from '@/components/toastStore';
import { useLiveStore } from '@/features/live/liveStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { evaluateFix, isBetterStart, nextHeading } from './filter';
import { checkGeolocationSupport, failureFromError, gpsMessage, toFix, type GpsFailure } from './geolocation';
import { useGpsHelpStore } from './gpsHelpStore';
import { INITIAL_GPS, useGpsStore, type Fix, type GpsIssue } from './gpsStore';
import { isNative } from '@/lib/platform';
import type { NativeWatch } from './nativeGps';
import { acquireWakeLock, releaseWakeLock } from './wakeLock';

const LOST_AFTER_MS = 15_000;
const LOST_CHECK_MS = 2_000;
const QUICK_FIX_MAX_AGE_MS = 10 * 60_000;
const QUICK_FIX_TIMEOUT_MS = 5_000;
// Sans première position du service natif à ce délai, celle du navigateur prend le relais (plugin absent, Google Play Services manquants…).
const NATIVE_FALLBACK_MS = 8_000;
const NATIVE_FRESH_MS = 5_000;
// Toujours aucune position après ce délai : on aide à en trouver la cause.
const SLOW_SEARCH_MS = 20_000;

let watchId: number | null = null;
let lostTimer: ReturnType<typeof setInterval> | null = null;
let lastAccepted: Fix | null = null;
let lastReceivedAt = 0;
let started = false;
// Application Android/iOS : la position vient du plugin de géolocalisation, qui continue écran verrouillé (voir nativeGps).
let nativeWatch: NativeWatch | null = null;
let stopBackgroundWatch: (() => void) | null = null;
let nativeFixAt = 0;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
let slowTimer: ReturnType<typeof setTimeout> | null = null;

const set = useGpsStore.setState;
const get = useGpsStore.getState;

// La navigation et l'enregistrement affichent d'eux-mêmes la panne, avec l'aide : une notification en plus ferait doublon.
function reportFailure(failure: GpsFailure) {
  if (useNavStore.getState().status !== 'idle' || useRecorderStore.getState().status !== 'idle') return;
  useToastStore.getState().push({
    id: 'gps-error',
    kind: 'error',
    message: gpsMessage(failure),
    action: { label: 'Comment l’autoriser', run: () => useGpsHelpStore.getState().show() },
  });
}

const nativeIsFresh = (): boolean => Date.now() - nativeFixAt < NATIVE_FRESH_MS;

function reportSlowSearch() {
  if (!started || get().status !== 'searching') return;
  useToastStore.getState().push({
    id: 'gps-slow',
    kind: 'info',
    message: 'Toujours pas de position. Vérifiez que la localisation du téléphone est activée et autorisée pour Groad, ou sortez à l’extérieur.',
    durationMs: 12_000,
    action: { label: 'Comment faire', run: () => useGpsHelpStore.getState().show() },
  });
}

function onPosition(position: GeolocationPosition) {
  // Le service natif répond : la position du navigateur (relais) ne sert plus.
  if (nativeIsFresh()) return;
  onFix(toFix(position));
}

function onNativeFix(fix: Fix) {
  nativeFixAt = Date.now();
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  onFix(fix);
}

function onFix(fix: Fix) {
  lastReceivedAt = Date.now();

  const decision = evaluateFix(lastAccepted, fix);
  const state = get();
  const patch: Partial<ReturnType<typeof get>> = {
    status: 'active',
    fix,
    speed: decision.speedMs,
    heading: nextHeading(state.heading, fix, decision),
  };
  if (decision.accepted) {
    lastAccepted = fix;
    patch.tripDistance = state.tripDistance + decision.distanceM;
    patch.tripStartedAt = state.tripStartedAt ?? fix.timestamp;
  }
  set(patch);
}

function onError(error: GeolocationPositionError) {
  const failure = failureFromError(error);
  if (failure === 'denied') {
    onDenied('permission');
    return;
  }
  // Le navigateur continue d'appeler watchPosition : on signale seulement la perte de signal.
  if (get().status === 'active' && !nativeIsFresh()) set({ status: 'lost' });
}

function onDenied(reason: GpsIssue = 'permission') {
  stopGps();
  set({ status: 'denied', issue: reason });
  reportFailure(reason === 'services' ? 'servicesOff' : 'denied');
}

// Le suivi en arrière-plan n'est demandé que pendant un enregistrement, une navigation ou un partage : sinon le GPS et sa notification n'ont pas à rester.
const needsBackground = (): boolean =>
  useRecorderStore.getState().status === 'recording' || useNavStore.getState().status === 'running' || ['starting', 'live'].includes(useLiveStore.getState().status);

function beginNativeWatch() {
  void import('./nativeGps').then(({ createNativeWatch }) => {
    if (!started || nativeWatch) return;
    const watch = createNativeWatch({
      onFix: onNativeFix,
      onDenied,
      onFailure: () => {
        if (!started) return;
        // Plugin absent ou service natif en échec : la position du navigateur prend le relais.
        if (startWebFallback()) return;
        if (get().status !== 'searching') return;
        stopGps();
        set({ status: 'unavailable' });
        reportFailure('unavailable');
      },
    });
    nativeWatch = watch;
    fallbackTimer = setTimeout(() => {
      if (started && nativeFixAt === 0) startWebFallback();
    }, NATIVE_FALLBACK_MS);
    let wanted: boolean | null = null;
    const refresh = () => {
      const next = needsBackground();
      if (next === wanted) return;
      wanted = next;
      void watch.setBackground(next);
    };
    const stops = [useRecorderStore.subscribe(refresh), useNavStore.subscribe(refresh), useLiveStore.subscribe(refresh)];
    stopBackgroundWatch = () => stops.forEach((stop) => stop());
    refresh();
  });
}

function beginWatch() {
  if (isNative()) beginNativeWatch();
  else beginWebWatch();
}

// Renvoie false si le navigateur ne sait pas non plus localiser.
function startWebFallback(): boolean {
  if (watchId !== null) return true;
  if (!started || !('geolocation' in navigator)) return false;
  beginWebWatch();
  return true;
}

function beginWebWatch() {
  watchId = navigator.geolocation.watchPosition(onPosition, onError, {
    enableHighAccuracy: true,
    maximumAge: 1000,
    timeout: 30_000,
  });
  // Le GPS peut mettre longtemps à accrocher : une position rapide (réseau, ou mémorisée par l'appareil) sert d'abord.
  navigator.geolocation.getCurrentPosition(
    (position) => {
      if (watchId !== null && isBetterStart(get().fix, toFix(position))) onPosition(position);
    },
    () => {},
    { enableHighAccuracy: false, maximumAge: QUICK_FIX_MAX_AGE_MS, timeout: QUICK_FIX_TIMEOUT_MS },
  );
}

function endWatch() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (fallbackTimer) clearTimeout(fallbackTimer);
  fallbackTimer = null;
  stopBackgroundWatch?.();
  stopBackgroundWatch = null;
  void nativeWatch?.stop();
  nativeWatch = null;
}

function checkLost() {
  if (get().status === 'active' && Date.now() - lastReceivedAt > LOST_AFTER_MS) set({ status: 'lost' });
}

// Après une mise en veille, le navigateur peut avoir interrompu la surveillance : on la relance.
function onVisibilityChange() {
  if (document.visibilityState !== 'visible' || watchId === null) return;
  endWatch();
  beginWatch();
  if (useSettingsStore.getState().keepAwake) void acquireWakeLock();
}

export function startGps(): void {
  if (started) return;
  const unsupported = isNative() ? null : checkGeolocationSupport();
  if (unsupported) {
    set({ status: 'unavailable' });
    reportFailure(unsupported);
    return;
  }
  lastAccepted = null;
  lastReceivedAt = Date.now();
  nativeFixAt = 0;
  set({ ...INITIAL_GPS, status: 'searching', follow: get().follow });
  started = true;
  beginWatch();
  lostTimer = setInterval(checkLost, LOST_CHECK_MS);
  slowTimer = setTimeout(reportSlowSearch, SLOW_SEARCH_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  if (useSettingsStore.getState().keepAwake) void acquireWakeLock();
}

export function stopGps(): void {
  started = false;
  endWatch();
  if (lostTimer) clearInterval(lostTimer);
  lostTimer = null;
  if (slowTimer) clearTimeout(slowTimer);
  slowTimer = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  releaseWakeLock();
  lastAccepted = null;
  set({ ...INITIAL_GPS });
}
