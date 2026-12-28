import type { Map as MapLibreMap } from 'maplibre-gl';
import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { ensureVehicleImage } from '@/features/garage/vehicleImages';
import { smoothAngle, smoothValue } from '@/features/gps/followMath';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { positionFeatures } from '@/features/gps/positionFeatures';
import { EMPTY, lineFeature, setData } from '@/features/map/geojson';
import { useMapStore } from '@/features/map/mapStore';
import { SRC } from '@/features/map/style/sources';
import { useView3dStore } from '@/features/map/view3dStore';
import { pointAt } from '@/features/navigation/path';
import type { LngLat } from '@/lib/geo';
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
import { useFlyoverStore } from './flyoverStore';

const FRAME_MS = 33;
const INTRO_MS = 1800;
const TAU_BEARING = 0.8;
const TAU_ZOOM = 1.2;
const TRAIL_MS = 200;
const PUBLISH_MS = 100;
const GESTURES = ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const;

export interface FlyTarget {
  name: string;
  coords: LngLat[];
  // Distance et durée réelles du parcours : elles donnent la vitesse dont les vitesses du survol sont des multiples.
  distanceM?: number;
  durationS?: number;
}

interface Run {
  map: MapLibreMap;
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
  timers: ReturnType<typeof setTimeout>[];
  cleanup: (() => void)[];
}

let run: Run | null = null;
const store = useFlyoverStore;

function publish(r: Run, force = false) {
  const now = performance.now();
  if (!force && now - r.publishAt < PUBLISH_MS) return;
  r.publishAt = now;
  store.setState({ progress: r.distanceM / r.path.totalM, playing: r.playing });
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
  const path = flyPath(target.coords);
  if (path.totalM < MIN_FLY_M) {
    toast({ kind: 'info', message: 'Ce parcours est trop court pour un survol.' });
    return;
  }
  stopFlyover();

  const speed = store.getState().speed;
  const realMs = realSpeedMs(target.distanceM, target.durationS);
  const groundMs = groundSpeedMs(path.totalM, realMs, speed);
  const r: Run = {
    map,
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
    timers: [],
    cleanup: [],
  };
  run = r;

  // Dans cet ordre : le suivi GPS rend sa caméra, puis le survol devient actif avant que la 3D s'allume (useView3d s'en remet à lui).
  useGpsStore.getState().setFollow('off');
  useUiStore.getState().closePanel();
  store.getState().begin({ name: target.name, totalM: path.totalM, speed, durationS: flyDurationS(path.totalM, groundMs) });
  useView3dStore.getState().setOn(true);

  r.cleanup.push(
    useGpsStore.subscribe((s, prev) => {
      if (s.follow !== 'off' && prev.follow === 'off') stopFlyover();
    }),
    useMapStore.subscribe((s) => {
      if (s.map !== map) stopFlyover();
    }),
  );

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
  r.timers.forEach(clearTimeout);
  r.cleanup.forEach((f) => f());
  setData(r.map, SRC.navDone, EMPTY);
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

export function setFlySpeed(speed: FlySpeed): void {
  const r = run;
  if (!r) {
    store.setState({ speed });
    return;
  }
  r.groundMs = groundSpeedMs(r.path.totalM, r.realMs, speed);
  store.setState({ speed, durationS: flyDurationS(r.path.totalM, r.groundMs) });
}
