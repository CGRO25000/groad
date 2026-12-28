import { cumulative, pathBearing, pointAt, simplifyIndexes } from '@/features/navigation/path';
import type { LngLat } from '@/lib/geo';

// Vitesses du survol : multiples de la vitesse réelle du parcours.
export const FLY_SPEEDS = [15, 30, 60, 120] as const;
export type FlySpeed = (typeof FLY_SPEEDS)[number];
export const DEFAULT_FLY_SPEED: FlySpeed = 60;

export const FLY_PITCH = 68;
// En deçà, le parcours est trop court pour un survol.
export const MIN_FLY_M = 100;

const MIN_DURATION_S = 12;
// Au-delà, les tuiles de la carte n'arrivent plus à suivre.
const MAX_GROUND_MS = 1500;
const FALLBACK_REAL_MS = 11;
const SIMPLIFY_M = 3;

export interface FlyPath {
  // Tracé complet : ses distances sont celles de la navigation, donc de tous les jalons.
  coords: LngLat[];
  cum: number[];
  totalM: number;
  // Version allégée, avec les distances du tracé complet : la partie déjà survolée est redessinée souvent.
  trail: { coords: LngLat[]; cum: number[] };
}

// Tracé de survol d'un tracé de navigation (coordonnées et distances cumulées).
export function flyPath(coords: LngLat[], cum: number[] = cumulative(coords)): FlyPath {
  const kept = simplifyIndexes(coords, SIMPLIFY_M);
  return {
    coords,
    cum,
    totalM: cum[cum.length - 1] ?? 0,
    trail: { coords: kept.map((i) => coords[i]), cum: kept.map((i) => cum[i]) },
  };
}

// Vitesse moyenne du parcours en m/s ; une vitesse plausible à défaut de durée connue.
export function realSpeedMs(distanceM: number | undefined, durationS: number | undefined): number {
  if (!distanceM || !durationS || !(distanceM > 0) || !(durationS > 0)) return FALLBACK_REAL_MS;
  return Math.min(40, Math.max(1, distanceM / durationS));
}

// Vitesse de défilement au sol : le film dure au moins MIN_DURATION_S, et reste lisible sur une longue distance.
export function groundSpeedMs(totalM: number, realMs: number, factor: number): number {
  return Math.max(1, Math.min(realMs * factor, totalM / MIN_DURATION_S, MAX_GROUND_MS));
}

export const flyDurationS = (totalM: number, groundMs: number): number => (groundMs > 0 ? totalM / groundMs : 0);

// Plus on va vite, plus la caméra s'éloigne pour garder un paysage lisible.
const ZOOM_BY_MS: [ms: number, zoom: number][] = [
  [0, 15.4],
  [50, 15.2],
  [200, 14.6],
  [500, 14],
  [1000, 13.5],
  [1500, 13.2],
];

export function flyZoom(groundMs: number): number {
  const ms = Math.max(0, groundMs);
  for (let i = 1; i < ZOOM_BY_MS.length; i++) {
    const [m1, z1] = ZOOM_BY_MS[i];
    if (ms <= m1) {
      const [m0, z0] = ZOOM_BY_MS[i - 1];
      return z0 + ((z1 - z0) * (ms - m0)) / (m1 - m0);
    }
  }
  return ZOOM_BY_MS[ZOOM_BY_MS.length - 1][1];
}

// Distance du point visé devant le véhicule : à peu près la même longueur à l'écran quel que soit le zoom.
export const lookAheadM = (zoom: number): number => 220 * 2 ** (15 - zoom);

// La caméra vise un point devant le véhicule, dans la direction moyenne du tracé qui suit.
export function cameraAim(path: FlyPath, distanceM: number, zoom: number): { center: LngLat; bearing: number } {
  const ahead = lookAheadM(zoom);
  return { center: pointAt(path, distanceM + ahead), bearing: pathBearing(path, distanceM, ahead * 2) };
}

// Partie du tracé déjà parcourue, jusqu'à la position exacte.
export function trailTo(path: FlyPath, distanceM: number): LngLat[] {
  const { cum, coords } = path.trail;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= distanceM) lo = mid;
    else hi = mid - 1;
  }
  return [...coords.slice(0, lo + 1), pointAt(path, distanceM)];
}
