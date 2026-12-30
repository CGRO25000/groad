import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { autonomyWarning } from '@/features/autonomy/warning';
import { batterySaverActive } from '@/features/power/power';
import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import type { TraceEvent } from '@/features/analysis/types';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { useView3dStore } from '@/features/map/view3dStore';
import { isOffline } from '@/features/offline/offlineMode';
import type { Track } from '@/features/recording/types';
import type { Activity, Route } from '@/features/routes/types';
import { fetchLeg, RoutingError } from '@/features/routing/brouter';
import type { RouterManeuver, SurfaceRun } from '@/features/routing/types';
import { DEFAULT_TERRAIN, profileSpec } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { haversineM, type LngLat } from '@/lib/geo';
import { attentionAhead, attentionFor, type Attention } from './attention';
import {
  announceBin,
  etaSeconds,
  hasArrived,
  nextInstructionIndex,
  OFF_CONFIRM_FIXES,
  spokenText,
  warnDistanceM,
} from './guidance';
import { buildInstructions } from './instructions';
import { duskWarning, nightNote, weatherNote } from './liveAlerts';
import { useNavStore, type NavProfile } from './navStore';
import { buildRoutePath, buildTrackPath, cumulative, pointAt, snapToPath } from './path';
import { detourIsPoor, fartherRejoin, rejoinPoint, remainingVia, spliceDetour } from './reroute';
import type { NavPath } from './types';

export type NavTarget = { kind: 'route'; route: Route } | { kind: 'track'; track: Track };

// Les positions plus imprécises ne servent pas à situer le véhicule sur le tracé.
const MAX_ACCURACY_M = 100;
const MIN_PATH_M = 50;

const nav = useNavStore;

let unsubscribe: (() => void) | null = null;
let said = new Set<string>();
let offCount = 0;
// Alerte de coucher du soleil : une seule fois par navigation, vérifiée au plus une fois par minute.
let duskSaid = false;
let lastDuskCheck = 0;
let weatherAbort: AbortController | null = null;
// Passages du parcours suivi, pour recalculer leur distance sur un tracé modifié par un recalcul.
let navEvents: TraceEvent[] = [];
let rerouteAbort: AbortController | null = null;
let lastRerouteFailAt = 0;
// Après un échec, le recalcul automatique ne réessaie pas avant ce délai.
const REROUTE_RETRY_MS = 30_000;
// Un recalcul sans réponse au bout de ce délai est abandonné (le service est réessayé une fois) : la navigation ne reste pas bloquée sur « Recalcul… ».
const REROUTE_TIMEOUT_MS = 12_000;
// Au-delà, la dernière position connue est trop ancienne pour y faire partir un itinéraire.
const MAX_FIX_AGE_MS = 30_000;
// État de la vue 3D avant la navigation, à rétablir à son arrêt ; null si la navigation ne l'a pas touchée.
let restore3d: boolean | null = null;

function enter3d() {
  if (!useSettingsStore.getState().nav3d || batterySaverActive()) return;
  const view = useView3dStore.getState();
  restore3d = view.on;
  view.setOn(true);
}

function leave3d() {
  if (restore3d === null) return;
  useView3dStore.getState().setOn(restore3d);
  restore3d = null;
}

function speak(text: string) {
  const { navVoice } = useSettingsStore.getState();
  if (!navVoice || nav.getState().voiceMuted || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  window.speechSynthesis.speak(utterance);
}

function speechAvailable(): boolean {
  return !useSettingsStore.getState().navVoice || nav.getState().voiceMuted || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function' ||
    (!window.speechSynthesis.speaking && !window.speechSynthesis.pending);
}

function buzz(pattern: number[]) {
  if (useSettingsStore.getState().navVibrate) navigator.vibrate?.(pattern);
}

function stopListening() {
  unsubscribe?.();
  unsubscribe = null;
}

export function stopNavigation(): void {
  stopListening();
  rerouteAbort?.abort();
  rerouteAbort = null;
  weatherAbort?.abort();
  weatherAbort = null;
  navEvents = [];
  said = new Set();
  offCount = 0;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  leave3d();
  nav.getState().reset();
}

function onFix(fix: Fix) {
  const state = nav.getState();
  if (state.status !== 'running' || !state.path || fix.accuracy > MAX_ACCURACY_M) return;

  const pos: LngLat = [fix.lng, fix.lat];
  const progress = snapToPath(state.path, pos, state.progress?.distanceM ?? null);

  // Sortie de parcours : confirmée sur plusieurs positions, levée avec une marge pour éviter les va-et-vient.
  const threshold = Math.max(useSettingsStore.getState().offRouteM, Math.min(fix.accuracy, 100));
  if (progress.offRouteM > threshold) offCount++;
  else if (progress.offRouteM <= threshold * 0.8) offCount = 0;

  let offRoute = state.offRoute;
  if (!offRoute && offCount >= OFF_CONFIRM_FIXES) offRoute = true;
  else if (offRoute && progress.offRouteM <= threshold * 0.8) offRoute = false;

  const gpsSpeed = useGpsStore.getState().speed;
  const speedMs =
    gpsSpeed !== null && gpsSpeed >= 1 ? (state.speedMs === null ? gpsSpeed : state.speedMs * 0.95 + gpsSpeed * 0.05) : state.speedMs;
  const maxDistanceM = offRoute ? state.maxDistanceM : Math.max(state.maxDistanceM, progress.distanceM);
  const nextIndex = nextInstructionIndex(state.instructions, progress.distanceM);
  const remainingM = state.path.totalM - progress.distanceM;

  if (offRoute !== state.offRoute) {
    if (offRoute) {
      buzz([250, 120, 250]);
      speak('Vous avez quitté le parcours');
    } else {
      speak('De retour sur le parcours');
    }
  }

  if (!offRoute && hasArrived(remainingM, maxDistanceM, state.path.totalM)) {
    buzz([300, 120, 300, 120, 300]);
    speak('Vous êtes arrivé');
    stopListening();
    nav.getState().update({ progress, maxDistanceM, offRoute, nextIndex, speedMs, status: 'arrived' });
    return;
  }

  if (!offRoute) {
    const announced = announce(nextIndex, progress.distanceM, gpsSpeed ?? speedMs);
    const warned = !announced && warnAhead(state.attention, progress.distanceM, state.activity);
    if (!announced && !warned) warnDusk(pos, remainingM, speedMs, state.activity);
  }
  nav.getState().update({ progress, maxDistanceM, offRoute, nextIndex, speedMs });
  handleReroute(offRoute);
}

// Prévient une fois, à l'approche du coucher du soleil, quand l'arrivée prévue tombe après lui.
function warnDusk(pos: LngLat, remainingM: number, speedMs: number | null, activity: Activity) {
  if (duskSaid || !useSettingsStore.getState().navWarnings || !speechAvailable()) return;
  const now = Date.now();
  if (now - lastDuskCheck < 60_000) return;
  lastDuskCheck = now;
  const warning = duskWarning(pos, now, etaSeconds(remainingM, speedMs, activity));
  if (!warning) return;
  duskSaid = true;
  const at = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  buzz([200, 100, 200]);
  speak(`Le soleil se couche dans ${warning.minutes} minutes`);
  useToastStore.getState().push({
    id: 'dusk',
    kind: 'info',
    message: `Coucher du soleil à ${at(warning.sunsetMs)} (dans ${warning.minutes} min) : arrivée prévue vers ${at(warning.arrivalMs)}.`,
  });
}

// Prévient une fois, à l'approche, du passage difficile ou réglementé le plus proche.
function warnAhead(list: Attention[], distanceM: number, activity: Activity) {
  if (!useSettingsStore.getState().navWarnings || !speechAvailable()) return false;
  for (const item of attentionAhead(list, distanceM, warnDistanceM(activity))) {
    const key = `warn|${Math.round(item.distanceM)}|${item.event.kind}`;
    if (said.has(key)) continue;
    said.add(key);
    const ahead = Math.max(10, Math.round((item.distanceM - distanceM) / 10) * 10);
    buzz([120, 60, 120]);
    speak(`Attention, ${item.event.label.toLowerCase()} dans ${ahead} mètres`);
    return true;
  }
  return false;
}

// Sortie de parcours : propose ou lance un recalcul selon le réglage ; l'état se réinitialise au retour sur le parcours.
function handleReroute(offRoute: boolean) {
  const { reroute, setReroute } = nav.getState();
  if (!offRoute) {
    // De retour sur le parcours : un calcul en cours ne sert plus, on l'abandonne.
    if (reroute.status === 'computing') rerouteAbort?.abort();
    if (reroute.status !== 'idle') setReroute({ status: 'idle', message: null });
    return;
  }
  const mode = useSettingsStore.getState().rerouteMode;
  if (mode === 'off' || reroute.status === 'computing' || reroute.status === 'dismissed') return;
  if (mode === 'ask') {
    if (reroute.status === 'idle') setReroute({ status: 'asking' });
  } else if (reroute.status === 'idle' || (reroute.status === 'failed' && Date.now() - lastRerouteFailAt > REROUTE_RETRY_MS)) {
    void rerouteNow();
  }
}

export function dismissReroute(): void {
  nav.getState().setReroute({ status: 'dismissed', message: null });
}

interface DetourLeg {
  coords: LngLat[];
  surface: SurfaceRun[];
  distanceM: number;
  maneuvers?: RouterManeuver[];
}

// Calcule un itinéraire de la position actuelle jusqu'à un point du parcours situé devant, puis suit ce nouveau tracé.
export async function rerouteNow(): Promise<void> {
  const state = nav.getState();
  const first = useGpsStore.getState().fix;
  if (state.status !== 'running' || !state.path || !first || state.reroute.status === 'computing') return;

  const fail = (message: string) => {
    lastRerouteFailAt = Date.now();
    nav.getState().setReroute({ status: 'failed', message });
  };
  if (Date.now() - first.timestamp > MAX_FIX_AGE_MS) {
    fail('Position GPS trop ancienne : le recalcul reprendra avec le prochain signal.');
    return;
  }
  const settings = useSettingsStore.getState();
  // Hors ligne, ou sans accord pour le calcul en ligne : calcul sur l'appareil, d'après les voies des tuiles de la carte (approximatif).
  const local = isOffline() || !settings.routingConsent;

  const basePath = state.path;
  // La progression connue lève l'ambiguïté d'un parcours qui repasse au même endroit (boucle, aller-retour).
  const hintM = state.progress?.distanceM ?? null;
  rerouteAbort?.abort();
  const abort = new AbortController();
  rerouteAbort = abort;
  nav.getState().setReroute({ status: 'computing', message: null });

  const spec = profileSpec(state.activity, state.profile.terrain, state.profile.difficulty, state.profile.avoid);
  const route = (from: LngLat, to: LngLat): Promise<DetourLeg> =>
    local
      ? import('./localRoute').then(({ routeLocally }) => routeLocally(from, to, state.activity, abort.signal, state.profile.avoid))
      : fetchLeg(from, to, spec, settings.routerUrl, abort.signal, state.activity, { timeoutMs: REROUTE_TIMEOUT_MS });

  try {
    let fix = first;
    for (let attempt = 0; ; attempt++) {
      const origin: LngLat = [fix.lng, fix.lat];
      const here = snapToPath(basePath, origin, hintM);
      let rejoin = rejoinPoint(basePath, here.distanceM, here.offRouteM);
      let leg = await route(origin, rejoin.lngLat);
      // Détour démesuré pour rejoindre ce point : une jonction plus loin donne parfois un trajet restant plus court.
      if (detourIsPoor(leg.distanceM, haversineM(origin, rejoin.lngLat)) && rejoin.distanceM < basePath.totalM) {
        const far = fartherRejoin(basePath, rejoin);
        const farLeg = await route(origin, far.lngLat).catch((error: unknown) => {
          if (abort.signal.aborted) throw error;
          return null;
        });
        if (farLeg && remainingVia(farLeg.distanceM, basePath, far) < remainingVia(leg.distanceM, basePath, rejoin)) {
          leg = farLeg;
          rejoin = far;
        }
      }

      const now = nav.getState();
      if (abort.signal.aborted || now.status !== 'running' || now.path !== basePath) return;
      // De retour sur le parcours pendant le calcul : le nouvel itinéraire ne sert plus.
      if (!now.offRoute) {
        now.setReroute({ status: 'idle', message: null });
        return;
      }
      const prefixM = haversineM(origin, leg.coords[0]);
      const maneuvers = leg.maneuvers?.map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + prefixM }));
      const path = spliceDetour(basePath, { coords: [origin, ...leg.coords], surface: leg.surface, maneuvers }, rejoin);

      // Le véhicule a roulé pendant le calcul : s'il n'est plus près du nouveau tracé, on recalcule depuis sa position actuelle.
      const latest = useGpsStore.getState().fix;
      const moved = latest !== null && latest !== fix && latest.accuracy <= MAX_ACCURACY_M;
      if (attempt === 0 && moved && snapToPath(path, [latest.lng, latest.lat], null).offRouteM > Math.max(settings.offRouteM, 60)) {
        fix = latest;
        continue;
      }

      said = new Set();
      offCount = 0;
      now.replacePath(path, buildInstructions(path), attentionFor(navEvents, path));
      // Position déjà connue sur le nouveau tracé : le bandeau ne repasse pas par « Recherche de votre position ».
      const at = moved ? latest : fix;
      const progress = snapToPath(path, [at.lng, at.lat], null);
      nav.getState().update({ progress, nextIndex: nextInstructionIndex(nav.getState().instructions, progress.distanceM) });
      buzz([150, 80, 150]);
      speak(local ? 'Itinéraire approximatif calculé sur la carte' : 'Nouvel itinéraire calculé');
      if (local) {
        useToastStore.getState().push({ id: 'reroute-local', kind: 'info', message: "Itinéraire approximatif calculé sur l'appareil, d'après les voies de la carte : gardez un œil sur la signalisation." });
      }
      return;
    }
  } catch (error) {
    if (abort.signal.aborted) return;
    fail(error instanceof RoutingError || (error instanceof Error && error.name === 'LocalRouteError') ? error.message : "Impossible de recalculer l'itinéraire.");
  }
}

// Annonce la prochaine indication une seule fois par palier de distance.
function announce(index: number, distanceM: number, speedMs: number | null) {
  const { instructions, activity } = nav.getState();
  const instruction = instructions[index];
  if (!instruction) return false;
  const ahead = instruction.distanceM - distanceM;
  const bin = announceBin(ahead, activity, speedMs);
  if (!bin) return false;

  const key = `${instruction.id}|${bin}`;
  if (said.has(key)) return false;
  said.add(key);
  if (bin === 'near') said.add(`${instruction.id}|far`);
  if (bin === 'now') {
    said.add(`${instruction.id}|far`);
    said.add(`${instruction.id}|near`);
    if (instruction.kind === 'turn' || instruction.kind === 'end' || instruction.kind === 'via') buzz([200]);
  }
  speak(spokenText(instruction, ahead, bin));
  return true;
}

export function setNavigationVoice(enabled: boolean): void {
  useSettingsStore.getState().setNavVoice(enabled);
  nav.getState().setVoiceMuted(!enabled);
  if (!enabled) {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    return;
  }
  const state = nav.getState();
  const instruction = state.instructions[state.nextIndex];
  const distanceM = state.progress?.distanceM;
  if (instruction && distanceM !== undefined && announceBin(instruction.distanceM - distanceM, state.activity, state.speedMs)) {
    for (const bin of ['far', 'near', 'now']) said.delete(`${instruction.id}|${bin}`);
    announce(state.nextIndex, distanceM, state.speedMs);
  } else speak('Guidage vocal activé');
}

// Après le lieu, on rejoint le parcours au moins à cette distance de lui (m), et à plus de MIN_REJOIN_M devant soi.
const DETOUR_REJOIN_M = 50;
const MIN_REJOIN_M = 150;

// Détour par un lieu : position actuelle, lieu, retour sur le parcours un peu plus loin, puis suite du parcours.
// Renvoie un message d'erreur, ou null si le nouvel itinéraire est suivi.
export async function detourVia(target: LngLat, name: string): Promise<string | null> {
  const state = nav.getState();
  const fix = useGpsStore.getState().fix;
  if (state.status !== 'running' || !state.path) return "Aucune navigation en cours.";
  if (!fix) return 'Position introuvable.';
  const settings = useSettingsStore.getState();
  // Comme pour le recalcul : sans réseau ou sans accord, calcul sur l'appareil d'après la carte (approximatif).
  const local = isOffline() || !settings.routingConsent;

  const origin: LngLat = [fix.lng, fix.lat];
  const basePath = state.path;
  const here = snapToPath(basePath, origin, state.progress?.distanceM ?? null).distanceM;
  const along = snapToPath(basePath, target, null).distanceM;
  const rejoinM = Math.min(basePath.totalM, Math.max(along + DETOUR_REJOIN_M, here + MIN_REJOIN_M));
  const rejoin = { distanceM: rejoinM, lngLat: pointAt(basePath, rejoinM) };

  rerouteAbort?.abort();
  // Un recalcul interrompu par ce détour ne doit pas laisser l'état sur « calcul en cours ».
  if (state.reroute.status === 'computing') nav.getState().setReroute({ status: 'idle', message: null });
  const abort = new AbortController();
  rerouteAbort = abort;
  try {
    type Leg = { coords: LngLat[]; surface: SurfaceRun[]; distanceM: number; maneuvers?: RouterManeuver[] };
    let to: Leg;
    let back: Leg;
    if (local) {
      const { routeLocally } = await import('./localRoute');
      to = await routeLocally(origin, target, state.activity, abort.signal, state.profile.avoid);
      back = await routeLocally(target, rejoin.lngLat, state.activity, abort.signal, state.profile.avoid);
    } else {
      const spec = profileSpec(state.activity, state.profile.terrain, state.profile.difficulty, state.profile.avoid);
      [to, back] = await Promise.all([
        fetchLeg(origin, target, spec, settings.routerUrl, abort.signal, state.activity, { timeoutMs: REROUTE_TIMEOUT_MS }),
        fetchLeg(target, rejoin.lngLat, spec, settings.routerUrl, abort.signal, state.activity, { timeoutMs: REROUTE_TIMEOUT_MS }),
      ]);
    }
    const now = nav.getState();
    if (abort.signal.aborted || now.status !== 'running' || now.path !== basePath) return 'Annulé.';

    const toCoords: LngLat[] = [origin, ...to.coords];
    const stopM = cumulative(toCoords).at(-1) ?? 0;
    const backStartM = stopM + haversineM(toCoords[toCoords.length - 1], back.coords[0]);
    const detourCoords: LngLat[] = [...toCoords, ...back.coords];
    const detourM = cumulative(detourCoords).at(-1) ?? 0;
    const maneuvers = to.maneuvers || back.maneuvers ? [
      ...(to.maneuvers ?? []).map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + haversineM(origin, to.coords[0]) })),
      ...(back.maneuvers ?? []).map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + backStartM })),
    ] : undefined;
    const fallbackRanges: [number, number][] = [];
    if (!to.maneuvers) fallbackRanges.push([0, stopM]);
    if (!back.maneuvers) fallbackRanges.push([stopM, detourM]);
    const path = spliceDetour(
      basePath,
      {
        coords: detourCoords,
        surface: [...to.surface, ...back.surface.map(([start, kind]): [number, typeof kind] => [start + to.distanceM, kind])],
        maneuvers,
        fallbackRanges,
        stop: { distanceM: stopM, name },
      },
      rejoin,
    );
    said = new Set();
    offCount = 0;
    now.replacePath(path, buildInstructions(path), attentionFor(navEvents, path));
    buzz([150, 80, 150]);
    return null;
  } catch (error) {
    if (abort.signal.aborted) return 'Annulé.';
    return error instanceof RoutingError || (error instanceof Error && error.name === 'LocalRouteError')
      ? error.message
      : "Impossible de calculer l'itinéraire.";
  }
}

export function startNavigation(target: NavTarget): boolean {
  const busy = busyReason('navigation');
  if (busy) {
    useToastStore.getState().push({ kind: 'info', message: busy });
    return false;
  }

  const path: NavPath = target.kind === 'route' ? buildRoutePath(target.route) : buildTrackPath(target.track);
  if (path.coords.length < 2 || path.totalM < MIN_PATH_M) {
    useToastStore.getState().push({ kind: 'error', message: 'Ce parcours est trop court pour être suivi.' });
    return false;
  }

  const item = target.kind === 'route' ? target.route : target.track;
  stopListening();
  rerouteAbort?.abort();
  said = new Set();
  offCount = 0;
  navEvents = target.kind === 'route' ? analysisOfRoute(target.route).events : (target.track.analysis?.events ?? []);
  const profile: NavProfile =
    target.kind === 'route'
      ? { terrain: target.route.terrain ?? DEFAULT_TERRAIN, difficulty: target.route.difficulty ?? 'medium', avoid: target.route.avoid }
      : { terrain: DEFAULT_TERRAIN, difficulty: 'medium' };
  nav.getState().begin({
    source: { kind: target.kind, id: item.id },
    route: target.kind === 'route' ? target.route : null,
    name: item.name,
    activity: item.activity,
    profile,
    path,
    instructions: buildInstructions(path),
    attention: attentionFor(navEvents, path),
  });

  useUiStore.getState().closePanel();
  enter3d();
  const gps = useGpsStore.getState();
  if (gps.status === 'off' || gps.status === 'denied' || gps.status === 'unavailable') startGps();
  const fresh = gps.fix !== null && Date.now() - gps.fix.timestamp < 15_000;
  // Sans position, la carte montre d'abord tout le parcours ; elle suivra le véhicule dès le premier signal.
  if (!fresh) fitPoints(path.coords, 'left');
  gps.setFollow('heading');
  unsubscribe = useGpsStore.subscribe((s, prev) => {
    if (s.fix && s.fix !== prev.fix) onFix(s.fix);
  });
  if (fresh && gps.fix) onFix(gps.fix);
  if (target.kind === 'route') {
    const warning = autonomyWarning(target.route);
    if (warning) useToastStore.getState().push({ id: 'autonomy', kind: 'error', message: warning });
  }
  announceTripConditions(path, item.activity);
  return true;
}

// Au départ : arrivée de nuit, puis météo du reste du parcours si l'utilisateur l'a autorisée (rien n'est envoyé sinon).
function announceTripConditions(path: NavPath, activity: Activity) {
  duskSaid = false;
  lastDuskCheck = 0;
  weatherAbort?.abort();
  weatherAbort = null;
  const settings = useSettingsStore.getState();
  if (!settings.navWarnings) return;
  const startMs = Date.now();
  const durationS = etaSeconds(path.totalM, null, activity);
  const night = nightNote(path, startMs, durationS);
  if (night) useToastStore.getState().push({ id: 'night-note', kind: 'info', message: night });
  if (!settings.weatherConsent || isOffline()) return;
  const controller = new AbortController();
  weatherAbort = controller;
  void weatherNote(path, startMs, durationS, controller.signal)
    .then((note) => {
      if (note && !controller.signal.aborted) useToastStore.getState().push({ id: 'nav-weather', kind: 'info', message: note });
    })
    .catch(() => {
      // La météo est un plus : sans réseau ou si le service répond mal, la navigation continue sans message.
    });
}
