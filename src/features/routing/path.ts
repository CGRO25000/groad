import { pathLengthM, routeCoords } from '@/features/routes/geometry';
import type { Route } from '@/features/routes/types';
import { haversineM, type LngLat } from '@/lib/geo';
import { DEFAULT_TERRAIN, profileKey } from './profiles';
import { EMPTY_PATH, type LegEntry, type PathInfo, type PathSegment, type RoutedLeg, type SurfaceRun, type SurfaceSplit } from './types';
import { splitTotalM, sumSplits, terrainM } from './surfaces';

const fmt = ([lng, lat]: LngLat) => `${lng.toFixed(5)},${lat.toFixed(5)}`;

// Un tronçon calculé est identifié par ses extrémités et par le profil de routage utilisé.
export function legKey(from: LngLat, to: LngLat, engine: string): string {
  return `${engine}|${fmt(from)}>${fmt(to)}`;
}

export const pointKey = fmt;

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

// Le moteur accroche le tracé à la voie la plus proche : on relie le point posé au début et à la fin du tronçon.
function connect(from: LngLat, coords: LngLat[], to: LngLat): LngLat[] {
  const out = coords.slice();
  if (haversineM(from, out[0]) > 0.5) out.unshift(from);
  if (haversineM(to, out[out.length - 1]) > 0.5) out.push(to);
  return out;
}

export interface PathInput {
  points: LngLat[];
  closed: boolean;
  engine: string;
  legs: Record<string, LegEntry>;
}

export function derivePath({ points, closed, engine, legs }: PathInput): PathInfo {
  const n = points.length;
  if (n === 0) return EMPTY_PATH;
  if (n === 1) return { ...EMPTY_PATH, coords: [points[0]], signature: 'single' };

  const count = closed && n >= 3 ? n : n - 1;
  const segments: PathSegment[] = [];
  for (let i = 0; i < count; i++) {
    const from = points[i];
    const to = points[(i + 1) % n];
    const key = legKey(from, to, engine);
    const entry = legs[key];

    if (entry && entry !== 'failed') {
      const prefixM = haversineM(from, entry.coords[0]);
      segments.push({
        key, from, to, coords: connect(from, entry.coords, to), state: 'routed', split: entry.split, surface: entry.surface, events: entry.events ?? [],
        ...(entry.maneuvers ? { maneuvers: entry.maneuvers.map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + (prefixM > 0.5 ? prefixM : 0) })) } : {}),
      });
    } else {
      segments.push({ key, from, to, coords: [from, to], state: entry === 'failed' ? 'failed' : 'pending', split: null, surface: null, events: null });
    }
  }

  const coords: LngLat[] = [];
  for (const segment of segments) {
    for (const point of segment.coords) {
      const last = coords[coords.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) coords.push(point);
    }
  }

  let split: SurfaceSplit | null = null;
  for (const segment of segments) {
    if (!segment.split) continue;
    split = split ? sumSplits(split, segment.split) : { ...segment.split };
  }

  return {
    coords,
    segments,
    signature: hash(segments.map((s) => `${s.key}:${s.state}`).join('|')),
    pending: segments.filter((s) => s.state === 'pending').length,
    failed: segments.filter((s) => s.state === 'failed').length,
    split,
  };
}

// Point situé à la fraction donnée de la longueur d'une ligne.
export function pointAlong(coords: LngLat[], fraction: number): LngLat {
  if (coords.length === 1) return coords[0];
  const target = pathLengthM(coords) * fraction;
  let walked = 0;
  for (let i = 1; i < coords.length; i++) {
    const length = haversineM(coords[i - 1], coords[i]);
    if (walked + length >= target && length > 0) {
      const t = (target - walked) / length;
      const [a, b] = [coords[i - 1], coords[i]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    walked += length;
  }
  return coords[coords.length - 1];
}

export interface Midpoint {
  // Indice d'insertion dans la liste des points.
  index: number;
  lngLat: LngLat;
}

// Poignées d'insertion posées sur le tracé (et non sur la corde entre deux points).
export function pathMidpoints(segments: PathSegment[]): Midpoint[] {
  return segments.map((segment, i) => ({ index: i + 1, lngLat: pointAlong(segment.coords, 0.5) }));
}

// Indice d'insertion (dans la liste des points) d'un point posé sur le tracé : celui du tronçon le plus proche. -1 sans tracé.
export function insertionIndexAt(segments: PathSegment[], at: LngLat): number {
  const ky = 111_195;
  const kx = ky * Math.cos((at[1] * Math.PI) / 180);
  let best = -1;
  let bestOff = Infinity;
  segments.forEach((segment, s) => {
    const { coords } = segment;
    for (let i = 0; i < coords.length - 1; i++) {
      const ax = (coords[i][0] - at[0]) * kx;
      const ay = (coords[i][1] - at[1]) * ky;
      const dx = (coords[i + 1][0] - at[0]) * kx - ax;
      const dy = (coords[i + 1][1] - at[1]) * ky - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const off = Math.hypot(ax + t * dx, ay + t * dy);
      if (off < bestOff) {
        bestOff = off;
        best = s;
      }
    }
  });
  return best === -1 ? -1 : best + 1;
}

export const terrainShare = (split: SurfaceSplit | null): number | null => {
  if (!split) return null;
  const total = splitTotalM(split);
  return total > 0 ? terrainM(split) / total : null;
};

export function legsFromRoute(route: Route): Record<string, RoutedLeg> {
  const legs: Record<string, RoutedLeg> = {};
  if (!route.legs) return legs;
  const engine = profileKey(route.activity, route.terrain ?? DEFAULT_TERRAIN, route.difficulty, route.avoid);
  const n = route.points.length;
  route.legs.forEach((leg, i) => {
    if (!leg.split) return;
    const key = legKey(route.points[i], route.points[(i + 1) % n], engine);
    legs[key] = { coords: leg.coords, distanceM: pathLengthM(leg.coords), split: leg.split, surface: leg.surface ?? [], events: leg.events, maneuvers: leg.maneuvers };
  });
  return legs;
}

// Tracé complet d'un parcours enregistré (tracé calculé, ou points reliés pour les anciens parcours en ligne droite).
export function routePath(route: Route): LngLat[] {
  if (!route.legs || route.legs.length === 0) return routeCoords(route.points, route.closed);
  const coords: LngLat[] = [];
  for (const leg of route.legs) {
    for (const point of leg.coords) {
      const last = coords[coords.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) coords.push(point);
    }
  }
  return coords;
}

export function routeSplit(route: Route): SurfaceSplit | null {
  return (
    route.legs?.reduce<SurfaceSplit | null>((sum, leg) => {
      if (!leg.split) return sum;
      return sum ? sumSplits(sum, leg.split) : { ...leg.split };
    }, null) ?? null
  );
}

// Types de voie le long du tracé complet : les séquences de chaque tronçon sont décalées de leur position de départ
// et ramenées à la longueur du tracé stocké (celle du moteur diffère de quelques mètres).
export function routeSurface(route: Route): SurfaceRun[] {
  const runs: SurfaceRun[] = [];
  let offset = 0;
  for (const leg of route.legs ?? []) {
    const length = pathLengthM(leg.coords);
    const raw = splitTotalM(leg.split);
    const scale = raw > 0 ? length / raw : 1;
    for (const [start, kind] of leg.surface ?? []) runs.push([offset + start * scale, kind]);
    offset += length;
  }
  return runs;
}
