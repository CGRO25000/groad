import { publicLink } from '@/features/cloud/config';
import { mainEmergencyNumber } from '@/features/country/countries';
import { useGpsStore } from '@/features/gps/gpsStore';
import { startGps } from '@/features/gps/gpsService';
import { useLiveStore } from '@/features/live/liveStore';
import { startLive } from '@/features/live/liveController';
import { viewerUrl } from '@/features/live/liveCore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { t } from '@/i18n/i18n';
import { alertText, type AlertReason } from './alertMessage';
import { CrashDetector } from './crash';
import { useSafetyStore } from './safetyStore';

// Temps laissé pour répondre « tout va bien » avant l'alarme.
export const CRASH_COUNTDOWN_MS = 30_000;
export const TIMER_COUNTDOWN_MS = 120_000;
export const TEST_COUNTDOWN_MS = 8_000;
const TIMER_CHECK_MS = 15_000;
const ALERT_TICK_MS = 1_000;

const set = useSafetyStore.getState().set;
const gpsRunning = () => ['searching', 'active', 'lost'].includes(useGpsStore.getState().status);

let audio: AudioContext | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let detector: CrashDetector | null = null;
let detectorSensitivity: string | null = null;
let motionHandler: ((event: DeviceMotionEvent) => void) | null = null;

// À appeler depuis un geste : les navigateurs n'autorisent le son qu'après un toucher.
export function unlockAudio(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // Pas de son : la vibration et l'écran restent.
  }
}

function beep(frequency: number, ms: number): void {
  try {
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    gain.gain.value = 0.35;
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + ms / 1000);
  } catch {
    // Son indisponible.
  }
}

const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Vibration indisponible.
  }
};

function stopTicker() {
  if (ticker) clearInterval(ticker);
  ticker = null;
  vibrate(0);
}

function startTicker() {
  stopTicker();
  ticker = setInterval(() => {
    const alert = useSafetyStore.getState().alert;
    if (!alert) return stopTicker();
    if (alert.phase === 'countdown') {
      if (Date.now() >= alert.deadline) return escalate();
      beep(660, 120);
      vibrate(150);
    } else {
      beep(1000, 350);
      vibrate([400, 150, 400]);
    }
  }, ALERT_TICK_MS);
}

export function currentAlertText(reason: AlertReason): string {
  const state = useSafetyStore.getState();
  const fix = useGpsStore.getState().fix;
  const session = useLiveStore.getState().session;
  return alertText({
    reason,
    name: state.ownerName,
    position: fix ? { lat: fix.lat, lng: fix.lng, at: fix.timestamp } : null,
    liveUrl: session ? viewerUrl(publicLink().origin, publicLink().base, session.id) : null,
    returnBy: state.returnBy,
    emergency: mainEmergencyNumber(useSettingsStore.getState().country),
    now: Date.now(),
  });
}

// Lance « Tout va bien ? » : un compte à rebours, puis l'alarme et le message prêt à envoyer.
export function triggerAlert(reason: AlertReason, countdownMs: number, test = false): void {
  if (useSafetyStore.getState().alert) return;
  const now = Date.now();
  set({ alert: { reason, phase: 'countdown', startedAt: now, deadline: now + countdownMs, test } });
  startGps();
  startTicker();
  vibrate([300, 100, 300]);
}

// Demande d'aide immédiate : pas de compte à rebours.
export function sosNow(): void {
  const now = Date.now();
  useSafetyStore.getState().set({ alert: null });
  set({ alert: { reason: 'manual', phase: 'countdown', startedAt: now, deadline: now, test: false } });
  escalate();
}

// Fin du compte à rebours sans réponse : l'alarme sonne et le suivi en direct démarre pour que le contact voie la position.
export function escalate(): void {
  const alert = useSafetyStore.getState().alert;
  if (!alert || alert.phase === 'alarm') return;
  set({ alert: { ...alert, phase: 'alarm' } });
  startTicker();
  const { autoLive } = useSafetyStore.getState();
  if (autoLive && !alert.test && !useLiveStore.getState().session) {
    void startLive({ name: useSafetyStore.getState().ownerName, withRoute: false });
  }
}

// « Je vais bien » : tout s'arrête. Pour la minuterie, la minuterie est aussi levée.
export function dismissAlert(): void {
  const alert = useSafetyStore.getState().alert;
  stopTicker();
  detector?.reset();
  set({ alert: null, ...(alert?.reason === 'timer' ? { returnBy: null } : {}) });
}

// Reporte l'heure de retour (la minuterie dépassée devient une nouvelle minuterie).
export function snoozeTimer(ms: number): void {
  stopTicker();
  set({ alert: null, returnBy: Date.now() + ms });
}

export function setReturnBy(ms: number | null): void {
  set({ returnBy: ms });
}

type MotionPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

// iOS demande l'accès aux capteurs de mouvement, et seulement depuis un geste. Renvoie false si le téléphone n'a pas ces capteurs ou si l'accès est refusé.
export async function requestMotionAccess(): Promise<boolean> {
  if (typeof DeviceMotionEvent === 'undefined') return false;
  const api = DeviceMotionEvent as unknown as MotionPermission;
  if (typeof api.requestPermission !== 'function') return true;
  try {
    return (await api.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function startMonitor() {
  const sensitivity = useSafetyStore.getState().sensitivity;
  if (motionHandler && detectorSensitivity === sensitivity) return;
  stopMonitor();
  detector = new CrashDetector(sensitivity);
  detectorSensitivity = sensitivity;
  motionHandler = (event) => {
    const g = event.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    const speed = useGpsStore.getState().speed;
    if (detector?.feed(Date.now(), Math.hypot(g.x, g.y, g.z), speed) && !useSafetyStore.getState().alert) {
      triggerAlert('crash', CRASH_COUNTDOWN_MS);
    }
  };
  window.addEventListener('devicemotion', motionHandler);
}

function stopMonitor() {
  if (motionHandler) window.removeEventListener('devicemotion', motionHandler);
  motionHandler = null;
  detector = null;
  detectorSensitivity = null;
}

// Surveillance de la chute tant que le GPS tourne, et de la minuterie de retour ; à appeler une fois au démarrage de l'application.
export function bootSafety(): () => void {
  const sync = () => {
    const { crashEnabled } = useSafetyStore.getState();
    if (crashEnabled && gpsRunning()) startMonitor();
    else stopMonitor();
  };
  const checkTimer = () => {
    const { returnBy, alert } = useSafetyStore.getState();
    if (returnBy !== null && !alert && Date.now() >= returnBy) triggerAlert('timer', TIMER_COUNTDOWN_MS);
  };
  sync();
  checkTimer();
  const unsubscribeSafety = useSafetyStore.subscribe(sync);
  const unsubscribeGps = useGpsStore.subscribe((s, prev) => {
    if (s.status !== prev.status) sync();
  });
  const timer = setInterval(checkTimer, TIMER_CHECK_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') checkTimer();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    unsubscribeSafety();
    unsubscribeGps();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    stopMonitor();
    stopTicker();
  };
}

export const alertTitle = (reason: AlertReason): string =>
  reason === 'crash' ? t('Chute détectée') : reason === 'timer' ? t('Heure de retour dépassée') : t("Demande d'aide");
