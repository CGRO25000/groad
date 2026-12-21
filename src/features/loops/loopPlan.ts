import { destinationPoint, normalizeDeg, type LngLat } from '@/lib/geo';

// Une boucle routière est plus longue que le cercle qui la guide : premier essai, affiné ensuite d'après le résultat.
export const DEFAULT_FACTOR = 1.35;
export const LOOP_POINTS = 6;
// Écart accepté entre la longueur voulue et celle du parcours calculé.
export const LOOP_TOLERANCE = 0.12;
export const MIN_LOOP_KM = 3;
export const MAX_LOOP_KM = 500;

// Points d'un cercle qui passe par le départ : le premier est le départ, les suivants sont les étapes à relier dans l'ordre.
// bearing : direction du centre du cercle depuis le départ.
export function loopWaypoints(start: LngLat, targetM: number, bearing: number, factor = DEFAULT_FACTOR, count = LOOP_POINTS): LngLat[] {
  const radius = targetM / factor / (2 * Math.PI);
  const centre = destinationPoint(start, bearing, radius);
  const points: LngLat[] = [start];
  for (let i = 1; i < count; i++) {
    points.push(destinationPoint(centre, normalizeDeg(bearing + 180 + (i * 360) / count), radius));
  }
  return points;
}

// Facteur corrigé pour que la prochaine boucle se rapproche de la longueur voulue.
export function adjustFactor(factor: number, actualM: number, targetM: number): number {
  if (actualM <= 0 || targetM <= 0) return factor;
  return Math.min(4, Math.max(0.7, factor * (actualM / targetM)));
}

export const isCloseEnough = (actualM: number, targetM: number, tolerance = LOOP_TOLERANCE): boolean =>
  Math.abs(actualM - targetM) <= targetM * tolerance;

export const clampLoopKm = (km: number): number =>
  Number.isFinite(km) ? Math.min(MAX_LOOP_KM, Math.max(MIN_LOOP_KM, Math.round(km))) : MIN_LOOP_KM;

// Une courte boucle se cale mal sur le réseau avec beaucoup d'étapes rapprochées : on en pose moins.
export function pointsFor(targetM: number): number {
  if (targetM <= 15_000) return 4;
  if (targetM <= 60_000) return 5;
  return LOOP_POINTS;
}
