import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { getSheetHeight } from '@/app/useSheetHeight';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { ensureVehicleImage } from '@/features/garage/vehicleImages';
import { SRC } from '@/features/map/style/sources';
import { useView3dStore } from '@/features/map/view3dStore';
import { useNavStore } from '@/features/navigation/navStore';
import { pathBearing, pointAt } from '@/features/navigation/path';
import type { LngLat } from '@/lib/geo';
import { autoZoom, deadReckon, restPadding, smoothAngle, smoothPoint, smoothValue } from './followMath';
import { useGpsStore, type Fix, type FollowMode } from './gpsStore';
import { positionFeatures } from './positionFeatures';

const FRAME_MS = 33;
// Sans nouvelle mesure au-delà, on cesse d'extrapoler le déplacement.
const MAX_PREDICT_S = 2.5;
// En deçà, la position est projetée sur le parcours suivi.
const ON_ROUTE_M = 35;
const TAU_POS = 0.2;
const TAU_BEARING = 0.5;
const TAU_ZOOM = 1;
const TAU_ZOOM_BUTTON = 0.15;
const TAU_PITCH = 0.5;
const EASE_MS = 900;
// En navigation, la carte revient seule sur le véhicule après ce délai sans toucher.
const RETURN_MS = 10_000;
const TURN_ZOOM_M = 150;
const TURN_ZOOM_BONUS = 0.5;

interface Cam {
  center: LngLat;
  bearing: number;
  zoom: number;
  pitch: number;
}

interface Aim {
  center: LngLat;
  bearing: number | null;
  speedMs: number;
}

// Hauteur de la feuille du bas (publiée par useSheetHeight), nulle sur grand écran : lue sans toucher au style, car appelée à chaque image.
const sheetHeightPx = getSheetHeight;

// Caméra et repère de position façon Maps : le véhicule reste à la même place à l'écran et glisse en continu
// entre deux mesures (extrapolation de sa vitesse, projection sur le parcours en navigation).
let nudgeHandler: ((delta: number) => boolean) | null = null;

// Zoom des boutons + et − : pendant le suivi de la navigation, c'est la caméra qui l'applique (une animation serait
// interrompue à l'image suivante). Renvoie false quand le suivi n'est pas en cours.
export function nudgeZoom(delta: number): boolean {
  return nudgeHandler?.(delta) ?? false;
}

export function startFollowController(map: MapLibreMap): () => void {
  const container = map.getContainer();
  const now = () => performance.now();
  // Hauteur du conteneur mémorisée : la relire à chaque image forcerait un calcul de mise en page.
  let containerHeight = container.clientHeight;
  const sizeObserver = new ResizeObserver(() => {
    containerHeight = container.clientHeight;
  });
  sizeObserver.observe(container);

  let raf = 0;
  let lastFrame = 0;
  let cam: Cam | null = null;
  let anchor: { fix: Fix; at: number } | null = null;
  let mode: FollowMode = 'off';
  let starting = false;
  let manualZoom = false;
  // Zoom visé après un appui sur + ou − ; null sans demande en cours.
  let zoomGoal: number | null = null;
  let padded = false;
  let refineZoom = false;
  // Le suivi vient de passer en « nord en haut » : la carte se remet droite.
  let northUp = false;
  let lastPuck = '';
  let returnTimer: ReturnType<typeof setTimeout> | undefined;

  const initial = useGpsStore.getState().fix;
  if (initial) anchor = { fix: initial, at: now() };
  const unsubscribe = useGpsStore.subscribe((s, prev) => {
    if (s.fix && s.fix !== prev.fix) anchor = { fix: s.fix, at: now() };
  });

  const navigating = () => useNavStore.getState().status === 'running';

  function aim(at: number): Aim | null {
    if (!anchor) return null;
    const gps = useGpsStore.getState();
    const age = Math.min(Math.max(0, at - anchor.at) / 1000, MAX_PREDICT_S);
    const speedMs = gps.speed ?? 0;
    const nav = useNavStore.getState();
    if (nav.status === 'running' && nav.path && nav.progress && !nav.offRoute && nav.progress.offRouteM < ON_ROUTE_M) {
      const d = Math.min(nav.path.totalM, nav.progress.distanceM + (speedMs >= 1 ? speedMs * age : 0));
      return { center: pointAt(nav.path, d), bearing: pathBearing(nav.path, d), speedMs };
    }
    const here: LngLat = [anchor.fix.lng, anchor.fix.lat];
    const moving = speedMs >= 1 && gps.heading !== null;
    return { center: moving ? deadReckon(here, gps.heading!, speedMs, age) : here, bearing: gps.heading, speedMs };
  }

  const wantedPitch = () => {
    const view = useView3dStore.getState();
    return view.on ? view.pitch : 0;
  };

  function wantedZoom(aimed: Aim, current: number): number {
    if (navigating() && !manualZoom) {
      const nav = useNavStore.getState();
      const next = nav.instructions[nav.nextIndex];
      const near = next && nav.progress && next.kind === 'turn' && next.distanceM - nav.progress.distanceM < TURN_ZOOM_M;
      return autoZoom(aimed.speedMs) + (near ? TURN_ZOOM_BONUS : 0);
    }
    if (refineZoom && anchor && anchor.fix.accuracy <= 100) {
      refineZoom = false;
      return Math.max(current, 16);
    }
    return current;
  }

  function padding() {
    const rest = mode === 'heading' ? (useView3dStore.getState().on ? 0.75 : 0.7) : 0.5;
    return { ...restPadding(containerHeight, sheetHeightPx(), rest), left: 0, right: 0 };
  }

  function releasePadding() {
    if (!padded) return;
    padded = false;
    const p = map.getPadding();
    if (!p.top && !p.bottom && !p.left && !p.right) return;
    // Le centre visible ne doit pas sauter quand les marges disparaissent.
    const visible = map.unproject([container.clientWidth / 2, container.clientHeight / 2]);
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.jumpTo({ center: visible });
  }

  function drawPuck(center: LngLat, bearing: number | null) {
    if (!anchor) return;
    const key = `${center[0].toFixed(6)},${center[1].toFixed(6)},${bearing === null ? '-' : Math.round(bearing)}`;
    if (key === lastPuck) return;
    lastPuck = key;
    const vehicle = activeVehicle(useGarageStore.getState());
    const image = vehicle ? ensureVehicleImage(map, vehicle.icon, vehicle.color) : null;
    (map.getSource(SRC.position) as GeoJSONSource | undefined)?.setData(
      positionFeatures({ ...anchor.fix, lng: center[0], lat: center[1] }, bearing, image),
    );
  }

  // Rejoint en douceur la position suivie, puis le pilotage image par image prend le relais.
  function beginEase(at: number, aimed: Aim) {
    const headingUp = mode === 'heading';
    const target = aim(at + EASE_MS) ?? aimed;
    const zoom = navigating() ? autoZoom(target.speedMs) : Math.max(map.getZoom(), (anchor?.fix.accuracy ?? 0) > 100 ? 14 : 16);
    refineZoom = (anchor?.fix.accuracy ?? 0) > 100;
    const bearing = headingUp ? (target.bearing ?? map.getBearing()) : northUp ? 0 : map.getBearing();
    northUp = false;
    starting = true;
    padded = true;
    const finish = () => {
      if (!starting) return;
      starting = false;
      cam = { center: target.center, bearing: map.getBearing(), zoom: map.getZoom(), pitch: map.getPitch() };
    };
    map.once('moveend', finish);
    // Garde-fou : une animation sans changement peut ne pas signaler sa fin.
    setTimeout(finish, EASE_MS + 500);
    map.easeTo({ center: target.center, bearing, pitch: wantedPitch(), zoom, padding: padding(), duration: EASE_MS, essential: true });
  }

  function onModeChange(next: FollowMode) {
    const previous = mode;
    mode = next;
    clearTimeout(returnTimer);
    cam = null;
    starting = false;
    manualZoom = false;
    zoomGoal = null;
    lastPuck = '';
    northUp = next === 'follow';
    if (next === 'off') {
      releasePadding();
      if (previous !== 'off' && navigating()) {
        returnTimer = setTimeout(() => {
          if (navigating() && useGpsStore.getState().follow === 'off') useGpsStore.getState().setFollow('heading');
        }, RETURN_MS);
      }
    }
  }

  function frame(t: number) {
    raf = requestAnimationFrame(frame);
    if (t - lastFrame < FRAME_MS) return;
    const dt = lastFrame === 0 ? FRAME_MS / 1000 : Math.min((t - lastFrame) / 1000, 0.25);
    lastFrame = t;

    const follow = useGpsStore.getState().follow;
    if (follow !== mode) onModeChange(follow);
    if (mode === 'off') return;

    const aimed = aim(t);
    if (!aimed) return;

    if (starting) {
      drawPuck(aimed.center, aimed.bearing);
      return;
    }
    if (!cam) {
      beginEase(t, aimed);
      drawPuck(aimed.center, aimed.bearing);
      return;
    }

    const headingUp = mode === 'heading';
    const current = map.getZoom();
    if (zoomGoal !== null && Math.abs(zoomGoal - current) < 0.02) zoomGoal = null;
    const zoomTarget = zoomGoal ?? wantedZoom(aimed, current);
    // Un zoom fait au doigt reste maître tant que le suivi n'est pas relancé.
    const autoZooming = navigating() && !manualZoom;
    cam = {
      center: smoothPoint(cam.center, aimed.center, dt, TAU_POS),
      bearing: headingUp ? smoothAngle(cam.bearing, aimed.bearing ?? cam.bearing, dt, TAU_BEARING) : map.getBearing(),
      zoom: smoothValue(autoZooming ? cam.zoom : current, zoomTarget, dt, zoomGoal !== null ? TAU_ZOOM_BUTTON : TAU_ZOOM),
      pitch: smoothValue(cam.pitch, wantedPitch(), dt, TAU_PITCH),
    };
    map.jumpTo({ center: cam.center, bearing: cam.bearing, zoom: cam.zoom, pitch: cam.pitch, padding: padding() });
    drawPuck(cam.center, aimed.bearing);
  }

  const setFollow = useGpsStore.getState().setFollow;
  const onDrag = () => setFollow('off');
  const onRotate = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent && useGpsStore.getState().follow === 'heading') setFollow('follow');
  };
  const onZoom = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) manualZoom = true;
  };
  map.on('dragstart', onDrag);
  map.on('rotatestart', onRotate);
  map.on('zoomstart', onZoom);
  nudgeHandler = (delta) => {
    if (mode === 'off' || !navigating() || !cam) return false;
    manualZoom = true;
    zoomGoal = Math.min(map.getMaxZoom(), Math.max(map.getMinZoom(), (zoomGoal ?? map.getZoom()) + delta));
    return true;
  };
  raf = requestAnimationFrame(frame);

  return () => {
    nudgeHandler = null;
    sizeObserver.disconnect();
    cancelAnimationFrame(raf);
    clearTimeout(returnTimer);
    unsubscribe();
    map.off('dragstart', onDrag);
    map.off('rotatestart', onRotate);
    map.off('zoomstart', onZoom);
  };
}
