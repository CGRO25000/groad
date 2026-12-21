import { useToastStore } from '@/components/toastStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { evaluateFix, isBetterStart, nextHeading } from './filter';
import { checkGeolocationSupport, failureFromError, GPS_MESSAGES, toFix, type GpsFailure } from './geolocation';
import { useGpsHelpStore } from './gpsHelpStore';
import { INITIAL_GPS, useGpsStore, type Fix } from './gpsStore';
import { acquireWakeLock, releaseWakeLock } from './wakeLock';

const LOST_AFTER_MS = 15_000;
const LOST_CHECK_MS = 2_000;
const QUICK_FIX_MAX_AGE_MS = 10 * 60_000;
const QUICK_FIX_TIMEOUT_MS = 5_000;

let watchId: number | null = null;
let lostTimer: ReturnType<typeof setInterval> | null = null;
let lastAccepted: Fix | null = null;
let lastReceivedAt = 0;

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
  const fix = toFix(position);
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

function beginWatch() {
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
  if (watchId !== null) return;
  const unsupported = checkGeolocationSupport();
  if (unsupported) {
    set({ status: 'unavailable' });
    reportFailure(unsupported);
    return;
  }
  lastAccepted = null;
  lastReceivedAt = Date.now();
  set({ ...INITIAL_GPS, status: 'searching', follow: get().follow });
  beginWatch();
  lostTimer = setInterval(checkLost, LOST_CHECK_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  if (useSettingsStore.getState().keepAwake) void acquireWakeLock();
}

export function stopGps(): void {
  endWatch();
  if (lostTimer) clearInterval(lostTimer);
  lostTimer = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  releaseWakeLock();
  lastAccepted = null;
  set({ ...INITIAL_GPS });
}
