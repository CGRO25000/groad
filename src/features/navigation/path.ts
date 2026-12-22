import type { Track } from '@/features/recording/types';
import { trackLines } from '@/features/recording/stats';
import type { Route } from '@/features/routes/types';
import type { RouterManeuver } from '@/features/routing/types';
import { routeSurface } from '@/features/routing/path';
import { bearingDeg, cumulativeM, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';
import type { NavPath, NavProgress } from './types';

const M_PER_DEG = 111_195;
// Deux portions du tracé à cette distance près de la position sont considérées équidistantes.
const TIE_M = 1;

export const cumulative = cumulativeM;

function pushUnique(coords: LngLat[], point: LngLat) {
  const last = coords[coords.length - 1];
  if (!last || last[0] !== point[0] || last[1] !== point[1]) coords.push(point);
}

// Tracé d'un parcours planifié : tronçons calculés mis bout à bout, étapes aux jonctions.
export function buildRoutePath(route: Route): NavPath {
  const coords: LngLat[] = [];
  const stopIndexes: number[] = [];
  const legRanges: { start: number; end: number; maneuvers?: RouterManeuver[] }[] = [];

  if (route.legs && route.legs.length > 0) {
    route.legs.forEach((leg, i) => {
      const last = coords.at(-1);
      const first = leg.coords[0];
      const start = last && first && last[0] === first[0] && last[1] === first[1] ? coords.length - 1 : coords.length;
      for (const point of leg.coords) pushUnique(coords, point);
      if (coords.length > start) legRanges.push({ start, end: coords.length - 1, maneuvers: leg.maneuvers });
      if (i < route.legs!.length - 1) stopIndexes.push(coords.length - 1);
    });
  } else {
    const points = route.closed && route.points.length >= 3 ? [...route.points, route.points[0]] : route.points;
    points.forEach((point, i) => {
      pushUnique(coords, point);
      if (i > 0 && i < points.length - 1) stopIndexes.push(coords.length - 1);
    });
  }

  const cum = cumulative(coords);
  const maneuvers: RouterManeuver[] = [];
  const fallbackRanges: [number, number][] = [];
  for (const leg of legRanges) {
    const startM = cum[leg.start];
    const endM = cum[leg.end];
    if (!leg.maneuvers) fallbackRanges.push([startM, endM]);
    else for (const maneuver of leg.maneuvers) {
      if (Number.isFinite(maneuver.distanceM) && maneuver.distanceM >= 0 && maneuver.distanceM <= endM - startM + 1) {
        maneuvers.push({ ...maneuver, distanceM: Math.min(endM, startM + maneuver.distanceM) });
      }
    }
  }
  return {
    coords,
    cum,
    totalM: cum[cum.length - 1] ?? 0,
    surface: routeSurface(route),
    stops: stopIndexes.map((i) => cum[i]),
    ...(route.legs && route.legs.length > 0 ? { maneuvers, fallbackRanges } : {}),
    ...(route.stepNames ? { stopNames: route.stepNames } : {}),
  };
}

// Douglas-Peucker sur des coordonnées projetées en mètres ; conserve toujours les extrémités. Renvoie les indices conservés.
export function simplifyIndexes(coords: LngLat[], toleranceM: number): number[] {
  if (coords.length < 3) return coords.map((_, i) => i);
  const lat0 = coords[0][1];
  const kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
  const xy = coords.map(([lng, lat]) => [(lng - coords[0][0]) * kx, (lat - lat0) * M_PER_DEG] as const);

  const keep = new Uint8Array(coords.length);
  keep[0] = 1;
  keep[coords.length - 1] = 1;
  const stack: [number, number][] = [[0, coords.length - 1]];

  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    const [ax, ay] = xy[first];
    const [bx, by] = xy[last];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstDist = toleranceM;
    for (let i = first + 1; i < last; i++) {
      const [px, py] = xy[i];
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const dist = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (dist > worstDist) {
        worst = i;
        worstDist = dist;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([first, worst], [worst, last]);
    }
  }
  const kept: number[] = [];
  keep.forEach((flag, i) => {
    if (flag === 1) kept.push(i);
  });
  return kept;
}

export function simplifyLine(coords: LngLat[], toleranceM: number): LngLat[] {
  return simplifyIndexes(coords, toleranceM).map((i) => coords[i]);
}

// Trace enregistrée : simplifiée pour garder une navigation fluide.
export function buildTrackPath(track: Track): NavPath {
  const coords: LngLat[] = [];
  for (const line of trackLines(track.points, track.breaks)) for (const point of line) pushUnique(coords, point);
  const simplified = simplifyLine(coords, 4);
  const cum = cumulative(simplified);
  return { coords: simplified, cum, totalM: cum[cum.length - 1] ?? 0, surface: [], stops: [] };
}

export function pointAt(path: Pick<NavPath, 'coords' | 'cum' | 'totalM'>, distanceM: number): LngLat {
  return interpolateAlong(path.coords, path.cum, Math.min(distanceM, path.totalM));
}

// Cap du tracé à une distance donnée, mesuré sur lookM mètres (en reculant tout près de l'arrivée).
export function pathBearing(path: Pick<NavPath, 'coords' | 'cum' | 'totalM'>, distanceM: number, lookM = 25): number {
  const d = Math.min(Math.max(0, distanceM), path.totalM);
  const from = d + lookM <= path.totalM ? d : Math.max(0, path.totalM - lookM);
  return bearingDeg(pointAt(path, from), pointAt(path, Math.min(path.totalM, from + lookM)));
}

// Premier indice de segment dont la fin dépasse la distance donnée.
function segmentAt(cum: number[], distanceM: number): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < distanceM) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(lo, cum.length - 2);
}

interface Candidate {
  segment: number;
  offM: number;
  distanceM: number;
  snapped: LngLat;
}

function scan(path: NavPath, pos: LngLat, from: number, to: number, aroundM: number | null): Candidate | null {
  const { coords, cum } = path;
  const ky = M_PER_DEG;
  const kx = M_PER_DEG * Math.cos((pos[1] * Math.PI) / 180);
  let best: Candidate | null = null;

  for (let i = Math.max(0, from); i <= Math.min(coords.length - 2, to); i++) {
    const ax = (coords[i][0] - pos[0]) * kx;
    const ay = (coords[i][1] - pos[1]) * ky;
    const dx = (coords[i + 1][0] - pos[0]) * kx - ax;
    const dy = (coords[i + 1][1] - pos[1]) * ky - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    const distanceM = cum[i] + t * (cum[i + 1] - cum[i]);
    // À égalité (aller-retour sur le même chemin), on garde la portion la plus proche de la progression précédente.
    const closer =
      best !== null &&
      aroundM !== null &&
      off <= best.offM + TIE_M &&
      Math.abs(distanceM - aroundM) < Math.abs(best.distanceM - aroundM);
    if (!best || off < best.offM - TIE_M || closer) {
      best = {
        segment: i,
        offM: off,
        distanceM,
        snapped: [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t],
      };
    }
  }
  return best;
}

const WINDOW_BACK_M = 200;
const WINDOW_AHEAD_M = 800;
// En deçà, la recherche locale suffit ; au-delà on cherche sur tout le tracé (retour sur le parcours ailleurs).
const LOCAL_ACCEPT_M = 60;

// Projette la position sur le tracé. Autour de la progression précédente d'abord, pour ne pas sauter sur une
// portion voisine (aller-retour, boucle) ; sur tout le tracé si la position en est éloignée.
export function snapToPath(path: NavPath, pos: LngLat, aroundM: number | null): NavProgress {
  const last = path.coords.length - 2;
  let best: Candidate | null = null;

  if (aroundM !== null) {
    const from = segmentAt(path.cum, Math.max(0, aroundM - WINDOW_BACK_M));
    const to = segmentAt(path.cum, aroundM + WINDOW_AHEAD_M);
    best = scan(path, pos, from, to, aroundM);
  }
  if (!best || best.offM > LOCAL_ACCEPT_M) {
    const global = scan(path, pos, 0, last, aroundM);
    if (global && (!best || global.offM + 20 < best.offM)) best = global;
  }

  const found = best ?? { segment: 0, offM: haversineM(pos, path.coords[0]), distanceM: 0, snapped: path.coords[0] };
  return {
    distanceM: found.distanceM,
    offRouteM: found.offM,
    segment: found.segment,
    snapped: found.snapped,
    bearingToRoute: bearingDeg(pos, found.snapped),
  };
}
