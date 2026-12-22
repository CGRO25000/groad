import type { RouterManeuver, SurfaceRun } from '@/features/routing/types';
import type { LngLat } from '@/lib/geo';
import { cumulative, pointAt } from './path';
import type { NavPath } from './types';

// Le nouvel itinéraire rejoint le parcours un peu plus loin que son point le plus proche, pour ne pas revenir en arrière.
export const REJOIN_AHEAD_M = 300;

export interface Rejoin {
  distanceM: number;
  lngLat: LngLat;
}

export function rejoinPoint(path: NavPath, fromM: number): Rejoin {
  const distanceM = Math.min(path.totalM, Math.max(0, fromM) + REJOIN_AHEAD_M);
  return { distanceM, lngLat: pointAt(path, distanceM) };
}

// Parcours à suivre après un recalcul : l'itinéraire de retour, puis la suite du parcours initial à partir du point de jonction.
// stop : étape située sur l'itinéraire de retour (distance depuis son début), par exemple un lieu où l'on veut s'arrêter.
export function spliceDetour(
  path: NavPath,
  detour: { coords: LngLat[]; surface: SurfaceRun[]; maneuvers?: RouterManeuver[]; fallbackRanges?: [number, number][]; stop?: { distanceM: number; name: string } },
  rejoin: Rejoin,
): NavPath {
  const coords: LngLat[] = [];
  const push = (point: LngLat) => {
    const last = coords[coords.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) coords.push(point);
  };

  detour.coords.forEach(push);
  push(rejoin.lngLat);
  const detourM = cumulative(coords).at(-1) ?? 0;
  path.coords.forEach((point, i) => {
    if (path.cum[i] > rejoin.distanceM) push(point);
  });

  const cum = cumulative(coords);
  const shift = detourM - rejoin.distanceM;
  const surface: SurfaceRun[] = [...detour.surface];
  const active = [...path.surface].reverse().find(([start]) => start <= rejoin.distanceM);
  if (active) surface.push([detourM, active[1]]);
  for (const [start, kind] of path.surface) if (start > rejoin.distanceM) surface.push([start + shift, kind]);

  const maneuvers = [
    ...(detour.maneuvers ?? []),
    ...(path.maneuvers ?? []).filter((maneuver) => maneuver.distanceM > rejoin.distanceM)
      .map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + shift })),
  ];
  const fallbackRanges: [number, number][] = detour.maneuvers ? [...(detour.fallbackRanges ?? [])] : [[0, detourM]];
  for (const [start, end] of path.fallbackRanges ?? [[0, path.totalM]]) {
    if (end > rejoin.distanceM) fallbackRanges.push([Math.max(start, rejoin.distanceM) + shift, end + shift]);
  }

  return {
    coords,
    cum,
    totalM: cum[cum.length - 1] ?? 0,
    surface,
    maneuvers,
    fallbackRanges,
    ...mergeStops(path, rejoin, shift, detour.stop),
  };
}

// Étapes conservées après la jonction (décalées), précédées de l'éventuelle étape du retour.
function mergeStops(path: NavPath, rejoin: Rejoin, shift: number, stop?: { distanceM: number; name: string }) {
  const kept = path.stops
    .map((distanceM, i) => ({ distanceM: distanceM + shift, name: path.stopNames?.[i] ?? null, old: distanceM }))
    .filter((s) => s.old > rejoin.distanceM);
  const all = stop ? [{ distanceM: stop.distanceM, name: stop.name as string | null }, ...kept] : kept;
  return { stops: all.map((s) => s.distanceM), stopNames: all.map((s) => s.name) };
}
