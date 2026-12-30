import { useToastStore } from '@/components/toastStore';
import { useLiveStore } from '@/features/live/liveStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { evaluateFix, isBetterStart, nextHeading } from './filter';
import { checkGeolocationSupport, failureFromError, GPS_MESSAGES, toFix, type GpsFailure } from './geolocation';
import { useGpsHelpStore } from './gpsHelpStore';
import { INITIAL_GPS, useGpsStore, type Fix } from './gpsStore';
import { isNative } from '@/lib/platform';
import type { NativeWatch } from './nativeGps';
import { acquireWakeLock, releaseWakeLock } from './wakeLock';

const LOST_AFTER_MS = 15_000;
const LOST_CHECK_MS = 2_000;
const QUICK_FIX_MAX_AGE_MS = 10 * 60_000;
const QUICK_FIX_TIMEOUT_MS = 5_000;

let watchId: number | null = null;
let lostTimer: ReturnType<typeof setInterval> | null = null;
let lastAccepted: Fix | null = null;
let lastReceivedAt = 0;
let started = false;
// Application Android/iOS : la position vient du plugin de géolocalisation, qui continue écran verrouillé (voir nativeGps).
let nativeWatch: NativeWatch | null = null;
let stopBackgroundWatch: (() => void) | null = null;

const set = useGpsStore.setState;
const get = useGpsStore.getState;

// La navigation et l'enregistrement affichent d'eux-mêmes la panne, avec l'aide : une notification en plus ferait doublon.
function reportFailure(failure: GpsFailure) {
  if (useNavStore.getState().status !== 'idle' || useRecorderStore.getState().status !== 'idle') return;
  useToastStore.getState().push({
    id: 'gps-error',
    kind: 'error',
    message: GPS_MESSAGES[failure],
    action: { label: 'Comment l’autoriser', run: () => useGpsHelpStore.getState().show() },
  });
}

function onPosition(position: GeolocationPosition) {
  onFix(toFix(position));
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
    stopGps();
    set({ status: 'denied' });
    reportFailure('denied');
    return;
  }
  // Le navigateur continue d'appeler watchPosition : on signale seulement la perte de signal.
  if (get().status === 'active') set({ status: 'lost' });
}

function onDenied() {
  stopGps();
  set({ status: 'denied' });
  reportFailure('denied');
}

// Le suivi en arrière-plan n'est demandé que pendant un enregistrement, une navigation ou un partage : sinon le GPS et sa notification n'ont pas à rester.
const needsBackground = (): boolean =>
  useRecorderStore.getState().status === 'recording' || useNavStore.getState().status === 'running' || ['starting', 'live'].includes(useLiveStore.getState().status);

function beginNativeWatch() {
  void import('./nativeGps').then(({ createNativeWatch }) => {
    if (!started || nativeWatch) return;
    const watch = createNativeWatch({
      onFix,
      onDenied,
      onFailure: () => {
        if (get().status !== 'searching') return;
        stopGps();
        set({ status: 'unavailable' });
        reportFailure('unavailable');
      },
    });
    nativeWatch = watch;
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
  if (isNative()) {
    beginNativeWatch();
    return;
  }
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
  set({ ...INITIAL_GPS, status: 'searching', follow: get().follow });
  started = true;
  beginWatch();
  lostTimer = setInterval(checkLost, LOST_CHECK_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  if (useSettingsStore.getState().keepAwake) void acquireWakeLock();
}

export function stopGps(): void {
  started = false;
  endWatch();
  if (lostTimer) clearInterval(lostTimer);
  lostTimer = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  releaseWakeLock();
  lastAccepted = null;
  set({ ...INITIAL_GPS });
}
