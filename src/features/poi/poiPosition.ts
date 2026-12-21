import { buildRoutePath, cumulative, snapToPath } from '@/features/navigation/path';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import type { Poi } from './poi';

export interface Located {
  // Distance depuis le départ, le long du tracé, du point du tracé le plus proche.
  alongM: number;
  // Écart entre le lieu et le tracé.
  offM: number;
}

export type LocatedPoi = Poi & Located;

// Position de lieux par rapport à une ligne quelconque (tracé en cours d'édition, reste du parcours suivi).
export function locateOnLine<T extends { lngLat: LngLat }>(coords: LngLat[], items: T[]): (T & Located)[] {
  if (items.length === 0) return [];
  if (coords.length < 2) return items.map((item) => ({ ...item, alongM: 0, offM: Infinity }));
  const cum = cumulative(coords);
  const path = { coords, cum, totalM: cum[cum.length - 1], surface: [], stops: [] };
  return items.map((item) => {
    const found = snapToPath(path, item.lngLat, null);
    return { ...item, alongM: found.distanceM, offM: found.offRouteM };
  });
}

// Position de lieux par rapport au tracé du parcours.
export function locateAll<T extends { lngLat: LngLat }>(route: Route, items: T[]): (T & Located)[] {
  if (items.length === 0) return [];
  const path = buildRoutePath(route);
  if (path.coords.length < 2) return items.map((item) => ({ ...item, alongM: 0, offM: Infinity }));
  return items.map((item) => {
    const found = snapToPath(path, item.lngLat, null);
    return { ...item, alongM: found.distanceM, offM: found.offRouteM };
  });
}

// Points d'intérêt du parcours, dans l'ordre du trajet.
export function locatePois(route: Route): LocatedPoi[] {
  return locateAll(route, route.pois ?? []).sort((a, b) => a.alongM - b.alongM);
}
