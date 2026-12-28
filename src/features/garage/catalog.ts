import type { Activity } from '@/features/routes/types';
import { normalizeText } from '@/features/geocoding/textMatch';
import { CATALOG_ROWS } from './catalogData';
import { fuzzyFilter, fuzzyScore } from './fuzzy';

// Catalogue des marques et modèles courants (motos, quads, 4x4 et voitures, VTT). Aucune liste ne peut être exhaustive : la saisie reste libre, le catalogue sert à suggérer (même avec une faute de frappe) et à reconnaître le gabarit du véhicule pour la vue 3D et le manuel.

export type BodyKind = 'enduro' | 'trail' | 'route' | 'quad' | 'quadsport' | 'suv' | 'pickup' | 'car' | 'van' | 'vtt';

export const BODY_LABEL: Record<BodyKind, string> = {
  enduro: 'Moto tout-terrain (enduro, cross, trial)',
  trail: 'Moto trail / aventure',
  route: 'Moto routière, roadster, scooter',
  quad: 'Quad de loisir ou utilitaire',
  quadsport: 'Quad sportif',
  suv: '4x4 / SUV',
  pickup: 'Pick-up',
  car: 'Voiture',
  van: 'Fourgon / utilitaire',
  vtt: 'VTT',
};

// Gabarit retenu quand le véhicule n'est pas dans le catalogue.
export const DEFAULT_KIND: Record<Activity, BodyKind | null> = { '4x4': 'suv', moto: 'trail', quad: 'quad', vtt: 'vtt', rando: null };

export interface CatalogModel {
  model: string;
  kind: BodyKind;
}

export interface ModelChoice extends CatalogModel {
  make: string;
}

type MakeTable = Map<string, CatalogModel[]>;

let tables: Map<Activity, MakeTable> | null = null;

function table(activity: Activity): MakeTable {
  if (!tables) {
    tables = new Map();
    for (const [rowActivity, kind, make, models] of CATALOG_ROWS) {
      const makes = tables.get(rowActivity) ?? new Map<string, CatalogModel[]>();
      tables.set(rowActivity, makes);
      const list = makes.get(make) ?? [];
      makes.set(make, list);
      const seen = new Set(list.map((entry) => normalizeText(entry.model)));
      for (const model of models.split(',')) {
        const name = model.trim();
        const key = normalizeText(name);
        if (key === '' || seen.has(key)) continue;
        seen.add(key);
        list.push({ model: name, kind });
      }
    }
  }
  return tables.get(activity) ?? new Map();
}

// Marques connues pour un type de véhicule, par ordre alphabétique.
export function makesFor(activity: Activity): string[] {
  return [...table(activity).keys()].sort((a, b) => a.localeCompare(b, 'fr'));
}

// Nombre de marques et de modèles du catalogue.
export function catalogSize(): { makes: number; models: number } {
  let makes = 0;
  let models = 0;
  for (const activity of ['4x4', 'moto', 'quad', 'vtt'] as const) {
    for (const list of table(activity).values()) {
      makes += 1;
      models += list.length;
    }
  }
  return { makes, models };
}

// Marque du catalogue correspondant à la saisie : exacte (sans accent ni casse), sinon la plus proche si la ressemblance est forte.
export function canonicalMake(activity: Activity, make: string): string | null {
  const wanted = normalizeText(make);
  if (wanted === '') return null;
  const makes = [...table(activity).keys()];
  const exact = makes.find((candidate) => normalizeText(candidate) === wanted);
  if (exact) return exact;
  const best = makes.map((candidate) => ({ candidate, score: fuzzyScore(make, candidate) })).sort((a, b) => b.score - a.score)[0];
  return best && best.score >= 0.8 ? best.candidate : null;
}

export function suggestMakes(activity: Activity, query: string, limit = 6): string[] {
  return fuzzyFilter(makesFor(activity), query, (make) => make, limit);
}

export function modelsOf(activity: Activity, make: string): CatalogModel[] {
  const canonical = canonicalMake(activity, make);
  return canonical ? (table(activity).get(canonical) ?? []) : [];
}

// Modèles proposés pour une saisie : ceux de la marque, ou de toutes les marques tant que la marque est vide ou inconnue.
export function suggestModels(activity: Activity, make: string, query: string, limit = 6): ModelChoice[] {
  const canonical = canonicalMake(activity, make);
  const pool: ModelChoice[] = [];
  for (const [name, list] of table(activity)) {
    if (canonical && name !== canonical) continue;
    for (const entry of list) pool.push({ ...entry, make: name });
  }
  return fuzzyFilter(pool, query, (entry) => (canonical ? entry.model : `${entry.make} ${entry.model}`), limit);
}

// Modèle du catalogue correspondant à la marque et au modèle saisis (tolère les fautes légères), ou null.
export function resolveModel(activity: Activity, make: string, model: string): ModelChoice | null {
  const canonical = canonicalMake(activity, make);
  if (!canonical || normalizeText(model) === '') return null;
  const wanted = normalizeText(model).replace(/ /g, '');
  const list = table(activity).get(canonical) ?? [];
  const exact = list.find((entry) => normalizeText(entry.model).replace(/ /g, '') === wanted);
  if (exact) return { ...exact, make: canonical };
  const best = list.map((entry) => ({ entry, score: fuzzyScore(model, entry.model) })).sort((a, b) => b.score - a.score)[0];
  return best && best.score >= 0.85 ? { ...best.entry, make: canonical } : null;
}

// Gabarit d'un véhicule : celui de son modèle du catalogue ; à défaut celui qui domine chez la marque, puis celui du type de véhicule.
export function bodyKindOf(activity: Activity, make: string, model: string): BodyKind | null {
  const found = resolveModel(activity, make, model);
  if (found) return found.kind;
  const list = modelsOf(activity, make);
  if (list.length > 0) {
    const counts = new Map<BodyKind, number>();
    for (const entry of list) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  return DEFAULT_KIND[activity];
}
