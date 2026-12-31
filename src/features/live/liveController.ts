import { useToastStore } from '@/components/toastStore';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { acquireWakeLock, releaseWakeLock } from '@/features/gps/wakeLock';
import { useNavStore } from '@/features/navigation/navStore';
import { batterySaverActive } from '@/features/power/power';
import { useSafetyStore } from '@/features/safety/safetyStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { endSession, createSession, LiveApiError, sendPosition } from './liveApi';
import { cleanName, fitRoute, positionOf, shouldSend, type LastSent } from './liveCore';
import { useLiveStore } from './liveStore';

const TICK_MS = 2_000;
// Une position plus vieille que cela (GPS perdu) n'est pas renvoyée comme si elle était fraîche.
const STALE_FIX_MS = 60_000;
// Un partage oublié s'arrête de lui-même, comme côté serveur.
const MAX_SESSION_MS = 24 * 3_600_000;
// Après l'arrivée, le partage reste actif un instant : la page de suivi (relue toutes les 5 s, 30 s en arrière-plan) voit la dernière position avant la fin.
const ARRIVAL_GRACE_MS = 30_000;

let timer: ReturnType<typeof setInterval> | null = null;
let lastSent: LastSent | null = null;
let lastAttemptAt = 0;
let failures = 0;
let inFlight = false;
// Tracé de navigation déjà transmis (null : aucun), pour ne renvoyer le tracé que s'il change.
let sentPath: unknown = null;
// Heure de retour déjà transmise (null : aucune), pour ne la renvoyer que si elle change.
let sentReturnBy: number | null = null;
let unsubscribeNav: (() => void) | null = null;
let arrivalTimer: ReturnType<typeof setTimeout> | null = null;

const set = useLiveStore.getState().set;
const toast = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

const gpsRunning = () => ['searching', 'active', 'lost'].includes(useGpsStore.getState().status);
const messageOf = (error: unknown) => (error instanceof LiveApiError ? error.message : 'Le partage a échoué.');
const navRoute = () => useNavStore.getState().path;

function stopTimers() {
  if (timer) clearInterval(timer);
  timer = null;
  if (arrivalTimer) clearTimeout(arrivalTimer);
  arrivalTimer = null;
  unsubscribeNav?.();
  unsubscribeNav = null;
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('online', onOnline);
  // Le verrou d'écran reste tant que le réglage « écran allumé » et le GPS en ont besoin.
  if (!(useSettingsStore.getState().keepAwake && gpsRunning())) releaseWakeLock();
}

function onVisible() {
  if (document.visibilityState !== 'visible') return;
  void acquireWakeLock();
  void tick(true);
}

function onOnline() {
  failures = 0;
  void tick(true);
  void flushEnded();
}

function begin() {
  stopTimers();
  lastSent = null;
  failures = 0;
  timer = setInterval(() => void tick(), TICK_MS);
  unsubscribeNav = useNavStore.subscribe((state, previous) => {
    if (state.status === 'arrived' && previous.status !== 'arrived') onNavArrived();
  });
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  void acquireWakeLock();
}

// Partage terminé sans appeler le serveur (déjà fini ou expiré de son côté).
function finishLocally() {
  stopTimers();
  set({ session: null, status: 'idle', error: null, lastSentAt: null, sent: 0 });
}

async function tick(force = false): Promise<void> {
  const { session } = useLiveStore.getState();
  if (!session || inFlight) return;
  if (Date.now() - session.startedAt > MAX_SESSION_MS) {
    toast('info', 'Le partage en direct s’est arrêté de lui-même au bout de 24 h.');
    void stopLive();
    return;
  }
  const gps = useGpsStore.getState();
  const fix = gps.fix;
  const now = Date.now();
  if (!fix || now - fix.timestamp > STALE_FIX_MS) return;
  // Après un échec, le nouvel essai attend de plus en plus longtemps (jusqu'à une minute).
  if (!force && failures > 0 && now - lastAttemptAt < Math.min(60_000, 4_000 * 2 ** failures)) return;
  const position = positionOf(fix, gps.speed, gps.heading);
  // Une heure de retour changée part tout de suite : elle compte plus que la fréquence d'envoi.
  const returnBy = useSafetyStore.getState().returnBy;
  const returnChanged = returnBy !== sentReturnBy;
  if (!force && failures === 0 && !returnChanged && !shouldSend(lastSent, now, position, batterySaverActive())) return;

  const path = session.withRoute ? navRoute() : null;
  const routeChanged = session.withRoute && path !== sentPath;
  inFlight = true;
  lastAttemptAt = now;
  try {
    await sendPosition(session.id, session.key, position, { route: routeChanged ? (path ? fitRoute(path.coords) : null) : undefined, returnBy: returnChanged ? returnBy : undefined });
    if (useLiveStore.getState().session?.id !== session.id) return;
    if (routeChanged) sentPath = path;
    if (returnChanged) sentReturnBy = returnBy;
    lastSent = { at: now, lng: position.lng, lat: position.lat };
    failures = 0;
    set({ status: 'live', error: null, lastSentAt: now, sent: useLiveStore.getState().sent + 1 });
  } catch (error) {
    if (!useLiveStore.getState().session) return;
    if (error instanceof LiveApiError && [401, 403, 404].includes(error.status)) {
      toast('info', 'Le partage en direct a pris fin.');
      finishLocally();
      return;
    }
    failures++;
    set({ status: 'error', error: messageOf(error) });
  } finally {
    inFlight = false;
  }
}

// Partages arrêtés alors que le serveur n'a pas pu être prévenu : on retente dès que possible, pour que la position n'y reste pas.
async function flushEnded(): Promise<void> {
  for (const ended of useLiveStore.getState().pendingEnd) {
    try {
      await endSession(ended.id, ended.key);
    } catch (error) {
      if (!(error instanceof LiveApiError) || ![401, 403, 404].includes(error.status)) continue;
    }
    useLiveStore.getState().set({ pendingEnd: useLiveStore.getState().pendingEnd.filter((p) => p.id !== ended.id) });
  }
}

export interface StartOptions {
  name: string;
  withRoute: boolean;
  // Arrête le partage de lui-même à l'arrivée du parcours suivi (sans effet si le tracé n'est pas partagé).
  stopOnArrival?: boolean;
}

// Arrivée du parcours suivi : la dernière position part tout de suite, puis le partage s'arrête (la position ne reste pas en ligne une fois arrivé).
function onNavArrived() {
  const { session } = useLiveStore.getState();
  if (!session?.stopOnArrival || arrivalTimer) return;
  void tick(true);
  arrivalTimer = setTimeout(() => {
    arrivalTimer = null;
    toast('success', 'Vous êtes arrivé : le partage en direct s’est arrêté.');
    void stopLive();
  }, ARRIVAL_GRACE_MS);
}

// Crée le partage et envoie aussitôt la position ; renvoie le message d'erreur en cas d'échec.
export async function startLive({ name, withRoute, stopOnArrival = false }: StartOptions): Promise<string | null> {
  const state = useLiveStore.getState();
  if (state.session || state.status === 'starting') return null;
  set({ status: 'starting', error: null });
  startGps();
  const path = withRoute ? navRoute() : null;
  try {
    const returnBy = useSafetyStore.getState().returnBy;
    const created = await createSession({ name: cleanName(name), route: path ? fitRoute(path.coords) : null, returnBy });
    sentReturnBy = returnBy;
    sentPath = path;
    set({ session: { ...created, name: cleanName(name), startedAt: Date.now(), withRoute: withRoute && path !== null, stopOnArrival: stopOnArrival && withRoute && path !== null }, status: 'live', error: null, lastSentAt: null, sent: 0 });
    begin();
    void tick(true);
    return null;
  } catch (error) {
    set({ status: 'idle', error: messageOf(error) });
    return messageOf(error);
  }
}

// Bouton unique de la navigation : démarre le partage avec le tracé et l'arrêt à l'arrivée, ou ajoute le tracé à un partage déjà actif (même lien).
export async function shareTripLive(): Promise<void> {
  const { session } = useLiveStore.getState();
  const nav = useNavStore.getState();
  const hasPath = nav.status === 'running' && nav.path !== null;
  if (!session) {
    await startLive({ name: nav.name, withRoute: hasPath, stopOnArrival: true });
    return;
  }
  if (!session.withRoute && hasPath) {
    set({ session: { ...session, withRoute: true, stopOnArrival: true } });
    void tick(true);
  }
}

export async function stopLive(): Promise<void> {
  const { session, pendingEnd } = useLiveStore.getState();
  stopTimers();
  set({ session: null, status: 'idle', error: null, lastSentAt: null, sent: 0 });
  if (!session) return;
  try {
    await endSession(session.id, session.key);
  } catch (error) {
    // Déjà fini côté serveur : rien à retenter ; sinon on réessaiera au retour du réseau.
    if (!(error instanceof LiveApiError) || ![401, 403, 404].includes(error.status)) {
      useLiveStore.getState().set({ pendingEnd: [...pendingEnd, { id: session.id, key: session.key }].slice(-10) });
    }
  }
}

// Au lancement de l'application : un partage encore actif reprend (le GPS aussi), et les arrêts en attente sont renvoyés.
export function bootLive(): () => void {
  const { session } = useLiveStore.getState();
  if (session) {
    if (Date.now() - session.startedAt > MAX_SESSION_MS) void stopLive();
    else {
      set({ status: 'live' });
      startGps();
      begin();
    }
  }
  void flushEnded();
  return stopTimers;
}
