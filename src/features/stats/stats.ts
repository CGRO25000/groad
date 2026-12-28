import type { Activity } from '@/features/routes/types';

export interface TrackLike {
  id: string;
  activity: Activity;
  startedAt: number;
  vehicleId?: string;
  stats: { distanceM: number; movingS: number; durationS: number; ascentM: number | null; maxSpeedMs: number };
}

export interface VehicleRef {
  id: string;
  name: string;
  activity: Activity;
}

// Véhicule à associer à une nouvelle trace : le véhicule actif s'il est du même type, sinon le seul véhicule de ce type.
export function vehicleIdFor(vehicles: VehicleRef[], activeId: string | null, activity: Activity): string | undefined {
  const active = vehicles.find((v) => v.id === activeId);
  if (active?.activity === activity) return active.id;
  const same = vehicles.filter((v) => v.activity === activity);
  return same.length === 1 ? same[0].id : undefined;
}

// Véhicule d'une trace : celui noté à l'enregistrement s'il existe encore ; pour une trace plus ancienne, le seul véhicule de ce type.
export function trackVehicleId(track: TrackLike, vehicles: VehicleRef[]): string | null {
  if (track.vehicleId && vehicles.some((v) => v.id === track.vehicleId)) return track.vehicleId;
  const same = vehicles.filter((v) => v.activity === track.activity);
  return same.length === 1 ? same[0].id : null;
}

export interface Totals {
  outings: number;
  distanceM: number;
  movingS: number;
  durationS: number;
  ascentM: number;
  maxSpeedMs: number;
}

const empty = (): Totals => ({ outings: 0, distanceM: 0, movingS: 0, durationS: 0, ascentM: 0, maxSpeedMs: 0 });

function add(totals: Totals, track: TrackLike): void {
  totals.outings += 1;
  totals.distanceM += track.stats.distanceM;
  totals.movingS += track.stats.movingS;
  totals.durationS += track.stats.durationS;
  totals.ascentM += track.stats.ascentM ?? 0;
  totals.maxSpeedMs = Math.max(totals.maxSpeedMs, track.stats.maxSpeedMs);
}

export const yearOf = (timestamp: number): number => new Date(timestamp).getFullYear();

export function yearsOf(tracks: TrackLike[]): number[] {
  return [...new Set(tracks.map((t) => yearOf(t.startedAt)))].sort((a, b) => b - a);
}

export interface Group {
  // Identifiant du véhicule, ou null pour les traces sans véhicule du garage.
  vehicleId: string | null;
  activity: Activity;
  totals: Totals;
}

export interface Aggregate {
  total: Totals;
  groups: Group[];
}

// Cumuls d'une année (ou de tout) pour l'ensemble des traces et pour chaque véhicule du garage ; les traces sans véhicule sont regroupées par type.
export function aggregate(tracks: TrackLike[], vehicles: VehicleRef[], year: number | 'all'): Aggregate {
  const total = empty();
  const byVehicle = new Map<string, Group>(vehicles.map((v) => [v.id, { vehicleId: v.id, activity: v.activity, totals: empty() }]));
  const loose = new Map<Activity, Group>();

  for (const track of tracks) {
    if (year !== 'all' && yearOf(track.startedAt) !== year) continue;
    add(total, track);
    const id = trackVehicleId(track, vehicles);
    let group = id ? byVehicle.get(id) : loose.get(track.activity);
    if (!group) {
      group = { vehicleId: null, activity: track.activity, totals: empty() };
      loose.set(track.activity, group);
    }
    add(group.totals, track);
  }
  return { total, groups: [...byVehicle.values(), ...[...loose.values()].sort((a, b) => b.totals.distanceM - a.totals.distanceM)] };
}

// Kilomètres faits avec un véhicule depuis une date (début des traces postérieur ou égal).
export function kmSince(tracks: TrackLike[], vehicles: VehicleRef[], vehicleId: string, since: number): number {
  let meters = 0;
  for (const track of tracks) if (track.startedAt >= since && trackVehicleId(track, vehicles) === vehicleId) meters += track.stats.distanceM;
  return meters / 1000;
}

// Heures de sortie (durée des traces) avec un véhicule depuis une date : le compteur d'heures d'un moteur d'enduro tourne aussi à l'arrêt.
export function hoursSince(tracks: TrackLike[], vehicles: VehicleRef[], vehicleId: string, since: number): number {
  let seconds = 0;
  for (const track of tracks) if (track.startedAt >= since && trackVehicleId(track, vehicles) === vehicleId) seconds += track.stats.durationS;
  return seconds / 3600;
}
