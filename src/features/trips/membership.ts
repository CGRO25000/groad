import type { Route } from '@/features/routes/types';
import { sortTrips } from './tripEdit';
import type { Trip } from './types';

// Voyage qui utilise un parcours ou une trace, et numéro de l'étape concernée.
export interface TripRef {
  id: string;
  name: string;
  day: number;
}

export interface Membership {
  routes: Map<string, TripRef[]>;
  tracks: Map<string, TripRef[]>;
  // Parcours créés par l'itinéraire automatique d'un voyage : ils se rangent avec leur voyage, pas avec les parcours créés à la main.
  generated: Set<string>;
}

const push = (map: Map<string, TripRef[]>, id: string, ref: TripRef): void => {
  const list = map.get(id) ?? [];
  list.push(ref);
  map.set(id, list);
};

export function membershipOf(trips: readonly Trip[]): Membership {
  const out: Membership = { routes: new Map(), tracks: new Map(), generated: new Set() };
  for (const trip of trips) {
    trip.stageIds.forEach((routeId, i) => {
      const ref: TripRef = { id: trip.id, name: trip.name, day: i + 1 };
      push(out.routes, routeId, ref);
      for (const trackId of trip.stageInfo?.[routeId]?.trackIds ?? []) push(out.tracks, trackId, ref);
    });
    for (const id of trip.autoRouteIds ?? []) out.generated.add(id);
  }
  return out;
}

export interface TripGroup {
  trip: Trip;
  // Parcours des étapes qui existent encore, dans l'ordre du voyage.
  stages: { route: Route; day: number }[];
}

// Voyages ayant au moins une étape, en cours d'abord, avec leurs parcours.
export function tripGroups(trips: readonly Trip[], routes: readonly Route[]): TripGroup[] {
  const byId = new Map(routes.map((r) => [r.id, r]));
  return sortTrips([...trips]).flatMap((trip) => {
    const stages = trip.stageIds.flatMap((id, i) => {
      const route = byId.get(id);
      return route ? [{ route, day: i + 1 }] : [];
    });
    return stages.length > 0 ? [{ trip, stages }] : [];
  });
}

// « Tour du Jura · jour 2 » ou « Tour du Jura, Alpes » quand plusieurs voyages utilisent le parcours.
export function tripsLabel(refs: readonly TripRef[] | undefined): string | null {
  if (!refs || refs.length === 0) return null;
  return refs.length === 1 ? `${refs[0].name} · jour ${refs[0].day}` : refs.map((r) => r.name).join(', ');
}
