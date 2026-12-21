import { useMemo } from 'react';
import { pickVehicle } from '@/features/autonomy/autonomy';
import { useGarageStore, type Vehicle } from '@/features/garage/garageStore';
import type { Track } from '@/features/recording/types';
import { useTracksStore } from '@/features/recording/tracksStore';
import type { Route } from '@/features/routes/types';
import { useRoutesStore } from '@/features/routes/routesStore';
import { planTrip, type TripPlan } from './plan';
import { summarizeTrip, type TripSummary } from './tripStats';
import { useTripsStore } from './tripsStore';
import type { Trip } from './types';

// Véhicule choisi pour le voyage, sinon celui du garage dont la consommation est connue, sinon le véhicule actif.
export function vehicleOf(trip: Trip, vehicles: Vehicle[], activeId: string | null, firstActivity: Vehicle['activity'] | undefined): Vehicle | null {
  const chosen = vehicles.find((v) => v.id === trip.vehicleId);
  if (chosen) return chosen;
  return pickVehicle(vehicles, activeId, firstActivity ?? 'moto') ?? vehicles.find((v) => v.id === activeId) ?? null;
}

export function useTripData(id: string | null) {
  const trip = useTripsStore((s) => s.trips.find((t) => t.id === id) ?? null);
  const routes = useRoutesStore((s) => s.routes);
  const tracks = useTracksStore((s) => s.tracks);
  const vehicles = useGarageStore((s) => s.vehicles);
  const activeId = useGarageStore((s) => s.activeId);

  const vehicle = useMemo(() => {
    if (!trip) return null;
    const first = routes.find((r) => r.id === trip.stageIds[0]);
    return vehicleOf(trip, vehicles, activeId, first?.activity);
  }, [trip, routes, vehicles, activeId]);
  const plan = useMemo<TripPlan | null>(() => (trip ? planTrip(trip, routes, { tracks, vehicle }) : null), [trip, routes, tracks, vehicle]);
  const summary = useMemo<TripSummary | null>(() => (trip && plan ? summarizeTrip(trip, plan) : null), [trip, plan]);
  return { trip, plan, summary, routes, tracks, vehicles, vehicle };
}

// Ce que reçoivent les onglets d'un voyage ouvert.
export interface TripData {
  trip: Trip;
  plan: TripPlan;
  summary: TripSummary;
  routes: Route[];
  tracks: Track[];
  vehicles: Vehicle[];
  vehicle: Vehicle | null;
}
