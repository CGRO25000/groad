import type { Activity } from '@/features/routes/types';

// Un entretien à faire tous les N kilomètres, N heures de moteur ou N mois (le premier atteint), à partir de la date du dernier entretien.
export interface MaintenanceItem {
  id: string;
  name: string;
  intervalKm?: number;
  intervalHours?: number;
  intervalMonths?: number;
  // Date (ms) du dernier entretien : les kilomètres et les heures des traces enregistrées depuis comptent dans l'usure.
  doneAt: number;
  // Kilomètres et heures déjà faits depuis cet entretien avant l'usage de Groad (pièce déjà usée au moment de l'ajout).
  baseKm?: number;
  baseHours?: number;
  // Tâche du manuel d'entretien du véhicule dont vient cet intervalle.
  taskId?: string;
}

export const MAX_MAINTENANCE_ITEMS = 40;
const ID = /^[\w-]{1,80}$/;
const MONTH_MS = 30.4375 * 86_400_000;

const num = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);

export function sanitizeMaintenance(v: unknown): MaintenanceItem[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: MaintenanceItem[] = [];
  for (const raw of v.slice(0, MAX_MAINTENANCE_ITEMS)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const intervalKm = num(r.intervalKm, 1, 500_000);
    const intervalHours = num(r.intervalHours, 0.5, 20_000);
    const intervalMonths = num(r.intervalMonths, 1, 240);
    if (typeof r.id !== 'string' || !ID.test(r.id) || seen.has(r.id)) continue;
    if (intervalKm === undefined && intervalHours === undefined && intervalMonths === undefined) continue;
    const name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (!name) continue;
    seen.add(r.id);
    out.push({
      id: r.id,
      name,
      intervalKm,
      intervalHours,
      intervalMonths,
      doneAt: num(r.doneAt, 0, 1e15) ?? 0,
      baseKm: num(r.baseKm, 0, 500_000),
      baseHours: num(r.baseHours, 0, 20_000),
      taskId: typeof r.taskId === 'string' && ID.test(r.taskId) ? r.taskId : undefined,
    });
  }
  return out;
}

export interface Template {
  name: string;
  intervalKm?: number;
  intervalHours?: number;
  intervalMonths?: number;
}

// Intervalles courants, à ajuster d'après le carnet d'entretien du constructeur.
export const MAINTENANCE_TEMPLATES: Record<Activity, Template[]> = {
  '4x4': [
    { name: 'Vidange moteur', intervalKm: 10000, intervalMonths: 12 },
    { name: 'Pneus', intervalKm: 40000 },
    { name: 'Plaquettes de frein', intervalKm: 30000 },
    { name: 'Filtre à air', intervalKm: 20000, intervalMonths: 24 },
    { name: 'Graissage des cardans', intervalKm: 5000 },
  ],
  moto: [
    { name: 'Vidange moteur', intervalKm: 6000, intervalMonths: 12 },
    { name: 'Chaîne : nettoyage et graissage', intervalKm: 500 },
    { name: 'Chaîne : remplacement', intervalKm: 20000 },
    { name: 'Pneus', intervalKm: 8000 },
    { name: 'Plaquettes de frein', intervalKm: 10000 },
    { name: 'Filtre à air', intervalKm: 12000, intervalMonths: 24 },
  ],
  quad: [
    { name: 'Vidange moteur', intervalKm: 3000, intervalMonths: 12 },
    { name: 'Chaîne ou cardan : graissage', intervalKm: 500 },
    { name: 'Pneus', intervalKm: 8000 },
    { name: 'Plaquettes de frein', intervalKm: 5000 },
    { name: 'Filtre à air', intervalKm: 3000, intervalMonths: 12 },
    { name: 'Soufflets de transmission', intervalKm: 5000 },
  ],
  vtt: [    { name: 'Chaîne', intervalKm: 2500 },
    { name: 'Plaquettes de frein', intervalKm: 3000 },
    { name: 'Pneus', intervalKm: 4000 },
    { name: 'Révision fourche et amortisseur', intervalKm: 1500, intervalMonths: 12 },
  ],
  rando: [{ name: 'Chaussures : état de la semelle', intervalKm: 800 }],
};

export type DueState = 'ok' | 'soon' | 'overdue';

export interface MaintenanceStatus {
  usedKm: number;
  usedHours: number;
  // Reste avant l'échéance sur chaque axe suivi (négatif : dépassé) ; null si l'entretien n'a pas d'intervalle sur cet axe.
  remainingKm: number | null;
  remainingHours: number | null;
  monthsSince: number;
  remainingMonths: number | null;
  state: DueState;
  // Avancement vers l'échéance, de 0 à 1 (plafonné), sur l'axe le plus avancé.
  ratio: number;
}

// tracksKm, tracksHours : kilomètres et heures des traces du véhicule enregistrées depuis le dernier entretien.
export function maintenanceStatus(item: MaintenanceItem, tracksKm: number, now: number, tracksHours = 0): MaintenanceStatus {
  const usedKm = (item.baseKm ?? 0) + tracksKm;
  const usedHours = (item.baseHours ?? 0) + tracksHours;
  const remainingKm = item.intervalKm === undefined ? null : item.intervalKm - usedKm;
  const remainingHours = item.intervalHours === undefined ? null : item.intervalHours - usedHours;
  const monthsSince = Math.max(0, (now - item.doneAt) / MONTH_MS);
  const remainingMonths = item.intervalMonths === undefined ? null : item.intervalMonths - monthsSince;
  const overdue = [remainingKm, remainingHours, remainingMonths].some((remaining) => remaining !== null && remaining <= 0);
  const soon =
    (remainingKm !== null && remainingKm <= Math.max(100, (item.intervalKm ?? 0) * 0.1)) ||
    (remainingHours !== null && remainingHours <= Math.max(1, (item.intervalHours ?? 0) * 0.1)) ||
    (remainingMonths !== null && remainingMonths <= 1);
  const ratio = Math.min(
    1,
    Math.max(item.intervalKm ? usedKm / item.intervalKm : 0, item.intervalHours ? usedHours / item.intervalHours : 0, item.intervalMonths ? monthsSince / item.intervalMonths : 0),
  );
  return { usedKm, usedHours, remainingKm, remainingHours, monthsSince, remainingMonths, state: overdue ? 'overdue' : soon ? 'soon' : 'ok', ratio };
}

export const newMaintenanceItem = (template: Template, id: string, now: number): MaintenanceItem => ({
  id,
  name: template.name,
  intervalKm: template.intervalKm,
  intervalHours: template.intervalHours,
  intervalMonths: template.intervalMonths,
  doneAt: now,
});
