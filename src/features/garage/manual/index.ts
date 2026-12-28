import type { Activity } from '@/features/routes/types';
import { MAX_MAINTENANCE_ITEMS, type MaintenanceItem } from '@/features/stats/maintenance';
import { bodyKindOf, resolveModel, type BodyKind } from '../catalog';
import { FE350_MANUAL_ID, fe350Manual } from './fe350';
import { genericManual } from './generic';
import { hasInterval, type Manual, type ManualTask } from './types';

export interface VehicleRef {
  activity: Activity;
  make: string;
  model: string;
  year?: number;
}

// Gabarit du véhicule (moto tout-terrain, 4x4, VTT…) : détermine le modèle 3D et le manuel générique.
export function bodyOf(vehicle: VehicleRef): BodyKind | null {
  return bodyKindOf(vehicle.activity, vehicle.make, vehicle.model);
}

// Manuel du véhicule : celui de son modèle quand il existe, sinon le manuel générique de son gabarit.
export function manualFor(vehicle: VehicleRef): Manual | null {
  const found = resolveModel(vehicle.activity, vehicle.make, vehicle.model);
  if (found && found.make === 'Husqvarna' && found.model === 'FE 350') return fe350Manual(vehicle.year);
  const kind = bodyOf(vehicle);
  return kind ? genericManual(kind) : null;
}

export const hasModelManual = (manual: Manual): boolean => manual.id === FE350_MANUAL_ID;

const nf = (n: number): string => n.toLocaleString('fr-FR');

// Fréquence en clair : « Tous les 15 h ou 750 km ».
export function intervalLabel(task: ManualTask): string {
  const parts = [
    task.intervalHours !== undefined && `${nf(task.intervalHours)} h`,
    task.intervalKm !== undefined && `${nf(task.intervalKm)} km`,
    task.intervalMonths !== undefined && `${nf(task.intervalMonths)} mois`,
  ].filter(Boolean);
  return parts.length > 0 ? `Tous les ${parts.join(' ou ')}` : 'À chaque sortie';
}

// Rappel suivi pour une tâche du manuel, s'il existe.
export function followedItem(maintenance: readonly MaintenanceItem[] | undefined, task: ManualTask): MaintenanceItem | undefined {
  return maintenance?.find((item) => item.taskId === task.id);
}

// Rappel d'entretien créé à partir d'une tâche, fait à l'instant donné (usure à zéro).
export function itemFromTask(task: ManualTask, id: string, now: number): MaintenanceItem {
  return {
    id,
    name: task.name,
    intervalKm: task.intervalKm,
    intervalHours: task.intervalHours,
    intervalMonths: task.intervalMonths,
    doneAt: now,
    taskId: task.id,
  };
}

// Rappels à ajouter pour suivre tout le manuel : tâches avec fréquence qui ne sont pas déjà suivies, dans la limite du nombre de rappels autorisé.
export function itemsToFollow(manual: Manual, existing: readonly MaintenanceItem[] | undefined, now: number, newId: () => string): MaintenanceItem[] {
  const current = existing ?? [];
  const room = Math.max(0, MAX_MAINTENANCE_ITEMS - current.length);
  return manual.tasks
    .filter((task) => hasInterval(task) && !followedItem(current, task))
    .slice(0, room)
    .map((task) => itemFromTask(task, newId(), now));
}
