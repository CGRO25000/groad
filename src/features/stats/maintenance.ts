import type { Activity } from '@/features/routes/types';

// Un entretien à faire tous les N kilomètres (et/ou tous les N mois), à partir de la date du dernier entretien.
export interface MaintenanceItem {
  id: string;
  name: string;
  intervalKm: number;
  intervalMonths?: number;
  // Date (ms) du dernier entretien : les kilomètres des traces enregistrées depuis comptent dans l'usure.
  doneAt: number;
  // Kilomètres déjà faits depuis cet entretien avant l'usage de Groad (pièce déjà usée au moment de l'ajout).
  baseKm?: number;
}

export const MAX_MAINTENANCE_ITEMS = 24;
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
    if (typeof r.id !== 'string' || !ID.test(r.id) || seen.has(r.id) || intervalKm === undefined) continue;
    const name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (!name) continue;
    seen.add(r.id);
    out.push({
      id: r.id,
      name,
      intervalKm,
      intervalMonths: num(r.intervalMonths, 1, 240),
      doneAt: num(r.doneAt, 0, 1e15) ?? 0,
      baseKm: num(r.baseKm, 0, 500_000),
    });
  }
  return out;
}

export interface Template {
  name: string;
  intervalKm: number;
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
  vtt: [
    { name: 'Chaîne', intervalKm: 2500 },
    { name: 'Plaquettes de frein', intervalKm: 3000 },
    { name: 'Pneus', intervalKm: 4000 },
    { name: 'Révision fourche et amortisseur', intervalKm: 1500, intervalMonths: 12 },
  ],
  rando: [{ name: 'Chaussures : état de la semelle', intervalKm: 800 }],
};

export type DueState = 'ok' | 'soon' | 'overdue';

export interface MaintenanceStatus {
  usedKm: number;
  remainingKm: number;
  monthsSince: number;
  remainingMonths: number | null;
  state: DueState;
  // Avancement vers l'échéance, de 0 à 1 (plafonné).
  ratio: number;
}

// tracksKm : kilomètres des traces du véhicule enregistrées depuis le dernier entretien.
export function maintenanceStatus(item: MaintenanceItem, tracksKm: number, now: number): MaintenanceStatus {
  const usedKm = (item.baseKm ?? 0) + tracksKm;
  const remainingKm = item.intervalKm - usedKm;
  const monthsSince = Math.max(0, (now - item.doneAt) / MONTH_MS);
  const remainingMonths = item.intervalMonths === undefined ? null : item.intervalMonths - monthsSince;
  const overdue = remainingKm <= 0 || (remainingMonths !== null && remainingMonths <= 0);
  const soon = remainingKm <= Math.max(100, item.intervalKm * 0.1) || (remainingMonths !== null && remainingMonths <= 1);
  const ratio = Math.min(1, Math.max(usedKm / item.intervalKm, item.intervalMonths ? monthsSince / item.intervalMonths : 0));
  return { usedKm, remainingKm, monthsSince, remainingMonths, state: overdue ? 'overdue' : soon ? 'soon' : 'ok', ratio };
}

export const newMaintenanceItem = (template: Template, id: string, now: number): MaintenanceItem => ({
  id,
  name: template.name,
  intervalKm: template.intervalKm,
  intervalMonths: template.intervalMonths,
  doneAt: now,
});
