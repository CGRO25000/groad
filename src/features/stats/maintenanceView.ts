import type { Vehicle } from '@/features/garage/garageStore';
import type { Track } from '@/features/recording/types';
import { maintenanceStatus, type MaintenanceItem, type MaintenanceStatus } from './maintenance';
import { kmSince } from './stats';

export interface ItemView {
  item: MaintenanceItem;
  status: MaintenanceStatus;
}

const RANK = { overdue: 0, soon: 1, ok: 2 } as const;

// Entretiens d'un véhicule avec leur état, les plus urgents d'abord ; les kilomètres viennent des traces enregistrées depuis le dernier entretien.
export function maintenanceViews(vehicle: Vehicle, vehicles: Vehicle[], tracks: Track[], now: number): ItemView[] {
  return (vehicle.maintenance ?? [])
    .map((item) => ({ item, status: maintenanceStatus(item, kmSince(tracks, vehicles, vehicle.id, item.doneAt), now) }))
    .sort((a, b) => RANK[a.status.state] - RANK[b.status.state] || a.status.remainingKm - b.status.remainingKm);
}

export interface Due {
  vehicle: Vehicle;
  views: ItemView[];
}

// Véhicules ayant au moins un entretien échu ou proche.
export function dueMaintenance(vehicles: Vehicle[], tracks: Track[], now: number): Due[] {
  return vehicles
    .map((vehicle) => ({ vehicle, views: maintenanceViews(vehicle, vehicles, tracks, now).filter((v) => v.status.state !== 'ok') }))
    .filter((d) => d.views.length > 0);
}

export function describeStatus(status: MaintenanceStatus): string {
  const km = Math.round(Math.abs(status.remainingKm));
  const fmt = (n: number) => n.toLocaleString('fr-FR');
  const parts: string[] = [];
  parts.push(status.remainingKm > 0 ? `dans ${fmt(km)} km` : `dépassé de ${fmt(km)} km`);
  if (status.remainingMonths !== null) {
    const months = Math.round(Math.abs(status.remainingMonths) * 10) / 10;
    parts.push(status.remainingMonths > 0 ? `ou ${String(months).replace('.', ',')} mois` : `${String(months).replace('.', ',')} mois de retard`);
  }
  return parts.join(' ');
}
