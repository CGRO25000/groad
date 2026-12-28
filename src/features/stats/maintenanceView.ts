import type { Vehicle } from '@/features/garage/garageStore';
import type { Track } from '@/features/recording/types';
import { maintenanceStatus, type MaintenanceItem, type MaintenanceStatus } from './maintenance';
import { hoursSince, kmSince } from './stats';

export interface ItemView {
  item: MaintenanceItem;
  status: MaintenanceStatus;
}

const RANK = { overdue: 0, soon: 1, ok: 2 } as const;

// Entretiens d'un véhicule avec leur état, les plus urgents d'abord ; kilomètres et heures viennent des traces enregistrées depuis le dernier entretien.
export function maintenanceViews(vehicle: Vehicle, vehicles: Vehicle[], tracks: Track[], now: number): ItemView[] {
  return (vehicle.maintenance ?? [])
    .map((item) => ({
      item,
      status: maintenanceStatus(
        item,
        kmSince(tracks, vehicles, vehicle.id, item.doneAt),
        now,
        item.intervalHours === undefined ? 0 : hoursSince(tracks, vehicles, vehicle.id, item.doneAt),
      ),
    }))
    .sort((a, b) => RANK[a.status.state] - RANK[b.status.state] || b.status.ratio - a.status.ratio);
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

const fmt = (n: number, digits = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });

// Usure sur chaque axe suivi : « 3,5 / 15 h · 120 / 750 km ».
export function usageLabel(item: MaintenanceItem, status: MaintenanceStatus): string {
  return [
    item.intervalHours !== undefined && `${fmt(status.usedHours, 1)} / ${fmt(item.intervalHours, 1)} h`,
    item.intervalKm !== undefined && `${fmt(Math.round(status.usedKm))} / ${fmt(item.intervalKm)} km`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Échéance en clair : « dans 7 000 km ou 8,6 mois », « dépassé de 3 h ».
export function describeStatus(status: MaintenanceStatus): string {
  const parts: string[] = [];
  const axis = (remaining: number | null, unit: string, digits: number) => {
    if (remaining === null) return;
    const amount = fmt(Math.abs(remaining), digits);
    if (remaining > 0) parts.push(`${parts.length === 0 ? 'dans' : 'ou'} ${amount} ${unit}`);
    else parts.push(unit === 'mois' ? `${amount} mois de retard` : `dépassé de ${amount} ${unit}`);
  };
  axis(status.remainingHours, 'h', 1);
  axis(status.remainingKm === null ? null : Math.round(status.remainingKm), 'km', 0);
  axis(status.remainingMonths === null ? null : Math.round(status.remainingMonths * 10) / 10, 'mois', 1);
  return parts.join(' ');
}
