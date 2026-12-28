import type { Feature } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { useEventsStore } from '@/features/analysis/eventsStore';
import type { Rating, TraceEvent } from '@/features/analysis/types';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { ensureVehicleImage } from '@/features/garage/vehicleImages';
import { smoothAngle, smoothValue } from '@/features/gps/followMath';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { positionFeatures } from '@/features/gps/positionFeatures';
import type { Mark } from '@/features/marks/marks';
import { EMPTY, lineFeature, pointFeature, setData } from '@/features/map/geojson';
import { ensureTurnIcon } from '@/features/map/mapImages';
import { useMapStore } from '@/features/map/mapStore';
import { SRC } from '@/features/map/style/sources';
import { useView3dStore } from '@/features/map/view3dStore';
import { buildInstructions } from '@/features/navigation/instructions';
import { pointAt } from '@/features/navigation/path';
import type { NavPath } from '@/features/navigation/types';
import type { Poi } from '@/features/poi/poi';
import { buildSeries, usableProfile, type KnownProfile, type Series } from '@/features/routes/profileSeries';
import { gainLoss } from '@/features/routes/stats';
import type { Activity } from '@/features/routes/types';
import { loadElevations } from '@/features/routes/usePathElevation';
import {
  cameraAim,
  flyDurationS,
  flyPath,
  flyZoom,
  FLY_PITCH,
  groundSpeedMs,
  MIN_FLY_M,
  realSpeedMs,
  trailTo,
  type FlyPath,
  type FlySpeed,
} from './flyoverMath';
import {
  buildStops,
  fuelGapM,
  groupStops,
  hudAt,
  placeToStops,
  slopeLabels,
  slopeLines,
  slopeProfile,
  sortStops,
  type Hud,
  type HudModel,
  type SlopeProfile,
  type Stop,
} from './flyoverStops';
import { useFlyoverStore, type FlySummary } from './flyoverStore';
import { PLACE_RANK, placeStops } from './places';
import { loadPlaces } from './placeTiles';

const FRAME_MS = 33;
const INTRO_MS = 1800;
const TAU_BEARING = 0.8;
const TAU_ZOOM = 1.2;
const TRAIL_MS = 200;
const PUBLISH_MS = 100;
// Un saut vers un jalon arrive un peu avant lui, pour le voir venir.
const APPROACH_M = 250;
const GESTURES = ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const;
// Directions que l'on remarque d'abord quand la carte est chargée de flèches.
const SHARP = new Set(['sharp-left', 'sharp-right', 'u-turn', 'roundabout', 'roundabout-left']);

export interface FlyTarget {
  name: string;
  // Tracé suivi : tous les jalons se mesurent sur lui.
  nav: NavPath;
  // Passages relevés, points d'intérêt et repères du parcours.
  events: TraceEvent[];
  pois: Poi[];
  marks: Mark[];
  // Altitudes déjà relevées sur ce tracé ; sinon elles sont lues dans les tuiles de relief.
  profile?: KnownProfile | null;
  rating?: Rating | null;
  activity?: Activity | null;
  ascentM?: number | null;
  descentM?: number | null;
  // Distance et durée réelles du parcours : elles donnent la vitesse dont les vitesses du survol sont des multiples.
  distanceM?: number;
  durationS?: number;
}

interface Run {
  map: MapLibreMap;
  target: FlyTarget;
  path: FlyPath;
  realMs: number;
  groundMs: number;
  distanceM: number;
  playing: boolean;
  // Vol d'approche vers le départ : la caméra n'est pas encore pilotée image par image.
  intro: boolean;
  cam: { bearing: number; zoom: number } | null;
  // L'utilisateur a réglé le zoom lui-même : la caméra le respecte.
  manualZoom: boolean;
  raf: number;
  last: number;
  trailAt: number;
  publishAt: number;
  wasOn: boolean;
  // Jalons connus d'emblée (directions, passages, intérêts), localités lues ensuite sur le réseau, et leur réunion.
  base: Stop[];
  places: Stop[];
  stops: Stop[];
  // Passages affichés sur la carte, dans l'ordre de leur `eventIndex`.
  shown: TraceEvent[];
  series: Series | null;
  slope: SlopeProfile | null;
  model: HudModel;
  lastAlert: number | null;
  abort: AbortController;
  timers: ReturnType<typeof setTimeout>[];
  cleanup: (() => void)[];
}

let run: Run | null = null;
const store = useFlyoverStore;

function summaryOf(r: Run): FlySummary {
  const { target } = r;
  const gain = r.series ? gainLoss(r.series.ele) : null;
  return {
    distanceM: r.path.totalM,
    durationS: target.durationS ?? null,
    ascentM: target.ascentM ?? gain?.ascent ?? null,
    descentM: target.descentM ?? gain?.descent ?? null,
    rating: target.rating ?? null,
    activity: target.activity ?? null,
    fuelGapM: fuelGapM(r.stops, r.path.totalM),
  };
}

function publish(r: Run, force = false) {
  const now = performance.now();
  if (!force && now - r.publishAt < PUBLISH_MS) return;
  r.publishAt = now;
  const hud: Hud = hudAt(r.model, r.distanceM);
  store.setState({ progress: r.distanceM / r.path.totalM, playing: r.playing, hud });
  // Le prochain passage se détache sur la carte.
  const index = hud.alert?.stop.eventIndex ?? null;
  if (index !== r.lastAlert) {
    r.lastAlert = index;
    useEventsStore.getState().select(index);
  }
}

function drawTrail(r: Run, force = false) {
  const now = performance.now();
  if (!force && now - r.trailAt < TRAIL_MS) return;
  r.trailAt = now;
  const trail = trailTo(r.path, r.distanceM);
  setData(r.map, SRC.navDone, trail.length >= 2 ? { type: 'FeatureCollection', features: [lineFeature(trail)] } : EMPTY);
}

function drawPuck(r: Run, bearing: number) {
  const vehicle = activeVehicle(useGarageStore.getState());
  const image = vehicle ? ensureVehicleImage(r.map, vehicle.icon, vehicle.color) : null;
  const [lng, lat] = pointAt(r.path, r.distanceM);
  const fix: Fix = { lng, lat, accuracy: 0, altitude: null, heading: bearing, speed: null, timestamp: Date.now() };
  setData(r.map, SRC.position, positionFeatures(fix, bearing, image));
}

// Tronçons colorés par pente, pourcentages des tronçons raides, pancartes des localités, flèches des directions.
function drawData(r: Run) {
  const features: Feature[] = [];
  const slope = r.model.slope;
  if (slope) {
    if (store.getState().slopeLine) for (const line of slopeLines(slope)) features.push(lineFeature(line.coords, { k: 'slope', color: line.color }));
    for (const label of slopeLabels(slope)) features.push(pointFeature(label.lngLat, { k: 'slopeLabel', text: label.text, color: label.color, ink: label.ink }));
  }
  for (const stop of r.stops) {
    if (stop.kind === 'place' && stop.placeClass) {
      features.push(pointFeature(pointAt(r.path, stop.distanceM), { k: 'sign', name: stop.label, cls: stop.placeClass, sort: PLACE_RANK[stop.placeClass] }));
    } else if (stop.kind === 'turn' && stop.turn && stop.turn !== 'straight' && stop.turn !== 'beeline') {
      features.push(pointFeature(stop.lngLat, { k: 'turn', icon: ensureTurnIcon(r.map, stop.turn), sort: SHARP.has(stop.turn) ? 0 : 1 }));
    }
  }
  setData(r.map, SRC.flyover, { type: 'FeatureCollection', features });
}

// Réunit les jalons, redessine la carte et met à jour ce que l'on affiche.
function refresh(r: Run) {
  r.stops = sortStops([...r.base, ...r.places]);
  r.model = { totalM: r.path.totalM, groups: groupStops(r.stops), slope: r.slope, surface: r.target.nav.surface };
  drawData(r);
  store.setState({ stops: r.stops, summary: summaryOf(r) });
  publish(r, true);
}

// Altitudes (profil enregistré ou tuiles de relief) puis localités (tuiles vectorielles) : chacune améliore l'affichage dès qu'elle arrive, et son absence ne gêne pas le survol.
function loadExtras(r: Run) {
  const { signal } = r.abort;
  void (async () => {
    try {
      const known = usableProfile(r.target.profile, r.path.totalM);
      const profile = known ?? (await loadElevations(r.path.coords, signal));
      if (run !== r) return;
      const series = profile.ele ? buildSeries(r.path.coords, profile.stepM, profile.ele) : null;
      if (!series) {
        store.setState({ elevation: 'unavailable' });
        return;
      }
      r.series = series;
      r.slope = slopeProfile(series);
      store.setState({ series, elevation: 'ready' });
      refresh(r);
    } catch {
      if (run === r && !signal.aborted) store.setState({ elevation: 'unavailable' });
    }
  })();

  void (async () => {
    try {
      const found = await loadPlaces(r.path.trail.coords, signal);
      if (run !== r) return;
      r.places = placeToStops(placeStops(r.path, found));
      store.setState({ places: 'ready' });
      refresh(r);
    } catch {
      if (run === r && !signal.aborted) store.setState({ places: 'unavailable' });
    }
  })();
}

function render(r: Run, dtS: number, snap = false) {
  const wanted = flyZoom(r.groundMs);
  if (!r.cam) r.cam = { bearing: r.map.getBearing(), zoom: r.manualZoom ? r.map.getZoom() : wanted };
  const cam = r.cam;
  cam.zoom = r.manualZoom ? r.map.getZoom() : smoothValue(cam.zoom, wanted, dtS, TAU_ZOOM);
  const aim = cameraAim(r.path, r.distanceM, cam.zoom);
  cam.bearing = snap ? aim.bearing : smoothAngle(cam.bearing, aim.bearing, dtS, TAU_BEARING);
  r.map.jumpTo({ center: aim.center, bearing: cam.bearing, zoom: cam.zoom });
  drawPuck(r, cam.bearing);
}

function schedule(r: Run) {
  if (r.raf === 0) r.raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  const r = run;
  if (!r) return;
  r.raf = 0;
  if (r.intro || !r.playing) return;
  const dtMs = now - r.last;
  if (dtMs < FRAME_MS) {
    schedule(r);
    return;
  }
  r.last = now;
  const dtS = Math.min(dtMs, 100) / 1000;
  r.distanceM = Math.min(r.path.totalM, r.distanceM + r.groundMs * dtS);
  const ended = r.distanceM >= r.path.totalM;
  if (ended) r.playing = false;
  render(r, dtS);
  drawTrail(r, ended);
  publish(r, ended);
  if (r.playing) schedule(r);
}

export function startFlyover(target: FlyTarget): void {
  const map = useMapStore.getState().map;
  const toast = useToastStore.getState().push;
  if (!map) {
    toast({ kind: 'error', message: "La carte n'est pas encore prête." });
    return;
  }
  const busy = busyReason('flyover');
  if (busy) {
    toast({ kind: 'info', message: busy });
    return;
  }
  const path = flyPath(target.nav.coords, target.nav.cum);
  if (path.totalM < MIN_FLY_M) {
    toast({ kind: 'info', message: 'Ce parcours est trop court pour un survol.' });
    return;
  }
  stopFlyover();

  const speed = store.getState().speed;
  const realMs = realSpeedMs(target.distanceM, target.durationS);
  const groundMs = groundSpeedMs(path.totalM, realMs, speed);
  const built = buildStops({ path, instructions: buildInstructions(target.nav), events: target.events, pois: target.pois, marks: target.marks });
  const r: Run = {
    map,
    target,
    path,
    realMs,
    groundMs,
    distanceM: 0,
    playing: false,
    intro: true,
    cam: null,
    manualZoom: false,
    raf: 0,
    last: 0,
    trailAt: 0,
    publishAt: 0,
    wasOn: useView3dStore.getState().on,
    base: built.stops,
    places: [],
    stops: built.stops,
    shown: built.events,
    series: null,
    slope: null,
    model: { totalM: path.totalM, groups: groupStops(built.stops), slope: null, surface: target.nav.surface },
    lastAlert: null,
    abort: new AbortController(),
    timers: [],
    cleanup: [],
  };
  run = r;

  // Dans cet ordre : le suivi GPS rend sa caméra, puis le survol devient actif avant que la 3D s'allume (useView3d s'en remet à lui).
  useGpsStore.getState().setFollow('off');
  useUiStore.getState().closePanel();
  store.getState().begin({ name: target.name, totalM: path.totalM, speed, durationS: flyDurationS(path.totalM, groundMs), summary: summaryOf(r) });
  useView3dStore.getState().setOn(true);

  r.cleanup.push(
    useGpsStore.subscribe((s, prev) => {
      if (s.follow !== 'off' && prev.follow === 'off') stopFlyover();
    }),
    useMapStore.subscribe((s) => {
      if (s.map !== map) stopFlyover();
    }),
    // La fiche du parcours efface les passages de la carte en se fermant : le survol les remet.
    useEventsStore.subscribe((s) => {
      if (run === r && s.events !== r.shown) s.setEvents(r.shown);
    }),
  );
  useEventsStore.getState().setEvents(r.shown);

  // Toucher la carte met le survol en pause : la caméra ne se bat pas avec le doigt.
  const onUser = (e: { type?: string; originalEvent?: unknown }) => {
    if (!e.originalEvent || r.intro) return;
    if (e.type === 'zoomstart') r.manualZoom = true;
    pauseFlyover();
  };
  for (const gesture of GESTURES) map.on(gesture, onUser);
  r.cleanup.push(() => {
    for (const gesture of GESTURES) map.off(gesture, onUser);
  });

  const zoom = flyZoom(groundMs);
  const aim = cameraAim(path, 0, zoom);
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  drawPuck(r, aim.bearing);
  drawTrail(r, true);
  refresh(r);
  loadExtras(r);

  const begin = () => {
    if (run !== r || !r.intro) return;
    r.intro = false;
    r.cam = null;
    r.playing = true;
    r.last = performance.now();
    publish(r, true);
    schedule(r);
  };
  map.easeTo({ center: aim.center, bearing: aim.bearing, pitch: FLY_PITCH, zoom, duration: INTRO_MS, essential: true });
  // Après easeTo : l'animation précédente, interrompue, aurait déjà signalé sa fin.
  map.once('moveend', begin);
  r.cleanup.push(() => map.off('moveend', begin));
  r.timers.push(setTimeout(begin, INTRO_MS + 700));
}

export function stopFlyover(): void {
  const r = run;
  if (!r) return;
  run = null;
  cancelAnimationFrame(r.raf);
  r.abort.abort();
  r.timers.forEach(clearTimeout);
  r.cleanup.forEach((f) => f());
  setData(r.map, SRC.navDone, EMPTY);
  setData(r.map, SRC.flyover, EMPTY);
  useEventsStore.getState().setEvents([]);
  store.getState().end();
  const view = useView3dStore.getState();
  if (!r.wasOn) view.setOn(false);
  else r.map.easeTo({ pitch: view.pitch, duration: 600 });
}

export function pauseFlyover(): void {
  const r = run;
  if (!r || !r.playing) return;
  r.playing = false;
  cancelAnimationFrame(r.raf);
  r.raf = 0;
  publish(r, true);
}

export function playFlyover(): void {
  const r = run;
  if (!r || r.intro || r.playing) return;
  const restart = r.distanceM >= r.path.totalM;
  if (restart) r.distanceM = 0;
  // Reprend depuis la vue actuelle : le cap, le zoom et l'inclinaison réglés à la main sont conservés.
  r.cam = null;
  r.playing = true;
  r.last = performance.now();
  if (restart) {
    render(r, 0, true);
    drawTrail(r, true);
  }
  publish(r, true);
  schedule(r);
}

export function toggleFlyover(): void {
  if (run?.playing) pauseFlyover();
  else playFlyover();
}

export function seekFlyover(progress: number): void {
  const r = run;
  if (!r || r.intro) return;
  r.distanceM = Math.min(1, Math.max(0, progress)) * r.path.totalM;
  render(r, 0, true);
  drawTrail(r, true);
  publish(r, true);
}

// Saute un peu avant un jalon (une localité, une direction, un passage) pour le voir arriver.
export function goToStop(stop: Stop): void {
  const r = run;
  if (r) seekFlyover(Math.max(0, stop.distanceM - APPROACH_M) / r.path.totalM);
}

export function setFlySpeed(speed: FlySpeed): void {
  const r = run;
  if (!r) {
    store.setState({ speed });
    return;
  }
  r.groundMs = groundSpeedMs(r.path.totalM, r.realMs, speed);
  store.setState({ speed, durationS: flyDurationS(r.path.totalM, r.groundMs) });
}

// Colore le tracé selon la pente, ou le laisse à sa couleur de voie.
export function setSlopeLine(on: boolean): void {
  store.setState({ slopeLine: on });
  if (run) drawData(run);
}
