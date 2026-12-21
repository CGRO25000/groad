import { RATING_LABEL, RATING_ORDER, type Rating } from '@/features/analysis/types';
import { ACTIVITY_INFO } from './activities';
import { ACTIVITIES, type Activity } from './types';

export type Period = 'all' | 'week' | 'month' | 'year';
export type SortKey = 'recent' | 'oldest' | 'distance' | 'shortest' | 'ascent' | 'name' | 'nameDesc' | 'rating';
export type GroupKey = 'none' | 'activity' | 'month' | 'rating';
// Part de terrain (hors route goudronnée) d'un parcours ou d'une trace.
export type TerrainClass = 'road' | 'mixed' | 'offroad';
// Utilisé par au moins un voyage, ou jamais.
export type TripScope = 'any' | 'in' | 'out';

export interface TraceFilter {
  query: string;
  activities: Activity[];
  period: Period;
  ratings: Rating[];
  sort: SortKey;
  // Distance en km et dénivelé positif en m ; null = pas de limite.
  minKm: number | null;
  maxKm: number | null;
  minAscentM: number | null;
  terrain: TerrainClass[];
  // Dates limites (AAAA-MM-JJ, incluses).
  from: string | null;
  to: string | null;
  // Seulement ce qui est téléchargé pour le mode hors ligne.
  offline: boolean;
  trip: TripScope;
  group: GroupKey;
}

export const NO_FILTER: TraceFilter = {
  query: '',
  activities: [],
  period: 'all',
  ratings: [],
  sort: 'recent',
  minKm: null,
  maxKm: null,
  minAscentM: null,
  terrain: [],
  from: null,
  to: null,
  offline: false,
  trip: 'any',
  group: 'none',
};

// Ce que la recherche sait d'un parcours ou d'une trace ; les champs facultatifs ne filtrent rien quand ils manquent.
export interface Facts {
  name: string;
  activity: Activity;
  distanceM: number;
  // Date de dernière modification (parcours) ou d'enregistrement (trace), en ms.
  at: number;
  rating: Rating | null;
  ascentM?: number | null;
  // Part de terrain entre 0 et 1 ; null quand la répartition des voies n'est pas connue.
  terrain?: number | null;
  // Autres textes cherchés avec le nom : notes, lieux, repères, voyages.
  text?: string;
  offline?: boolean;
  inTrip?: boolean;
}

const DAY_MS = 86_400_000;
export const PERIOD_DAYS: Record<Exclude<Period, 'all'>, number> = { week: 7, month: 30, year: 365 };
export const PERIOD_LABEL: Record<Period, string> = { all: 'Tout', week: '7 jours', month: '30 jours', year: '1 an' };

export const TERRAIN_LABEL: Record<TerrainClass, string> = { road: 'Surtout route', mixed: 'Mixte', offroad: 'Surtout terrain' };
const MIXED_FROM = 0.3;
const OFFROAD_FROM = 0.6;
export const terrainClassOf = (share: number): TerrainClass => (share < MIXED_FROM ? 'road' : share < OFFROAD_FROM ? 'mixed' : 'offroad');

export const TRIP_SCOPE_LABEL: Record<TripScope, string> = { any: 'Tous', in: 'Dans un voyage', out: 'Hors voyage' };

export const SORT_LABEL: Record<SortKey, string> = {
  recent: 'Plus récents',
  oldest: 'Plus anciens',
  distance: 'Plus longs',
  shortest: 'Plus courts',
  ascent: 'Plus de dénivelé',
  name: 'Nom (A-Z)',
  nameDesc: 'Nom (Z-A)',
  rating: 'Plus difficiles',
};

export const GROUP_LABEL: Record<GroupKey, string> = { none: 'Aucun', activity: 'Véhicule', month: 'Mois', rating: 'Difficulté' };

// Minuscules sans accents : « Écureuil » se trouve avec « ecureuil ».
export const normalize = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Début de la journée donnée (AAAA-MM-JJ) en heure locale, ou null si elle est invalide.
function dayStart(day: string | null): number | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = new Date(`${day}T00:00:00`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

const dayLabel = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

// Un critère actif, avec ce qu'il faut remettre à zéro pour le retirer.
export interface Criterion {
  id: string;
  label: string;
  clear: Partial<TraceFilter>;
}

// Critères actifs, un par pastille de résumé (le tri et le regroupement n'en sont pas).
export function criteria(f: TraceFilter): Criterion[] {
  const out: Criterion[] = [];
  const query = f.query.trim();
  if (query) out.push({ id: 'query', label: `« ${query} »`, clear: { query: '' } });
  for (const a of f.activities) out.push({ id: `activity-${a}`, label: ACTIVITY_INFO[a].label, clear: { activities: f.activities.filter((x) => x !== a) } });
  if (f.period !== 'all') out.push({ id: 'period', label: PERIOD_LABEL[f.period], clear: { period: 'all' } });
  if (f.from || f.to) {
    const label = f.from && f.to ? `${dayLabel(f.from)} au ${dayLabel(f.to)}` : f.from ? `Depuis le ${dayLabel(f.from)}` : `Jusqu'au ${dayLabel(f.to!)}`;
    out.push({ id: 'dates', label, clear: { from: null, to: null } });
  }
  if (f.minKm !== null || f.maxKm !== null) {
    const label = f.minKm !== null && f.maxKm !== null ? `${f.minKm} à ${f.maxKm} km` : f.minKm !== null ? `Au moins ${f.minKm} km` : `Au plus ${f.maxKm} km`;
    out.push({ id: 'distance', label, clear: { minKm: null, maxKm: null } });
  }
  if (f.minAscentM !== null) out.push({ id: 'ascent', label: `Au moins +${f.minAscentM} m`, clear: { minAscentM: null } });
  for (const t of f.terrain) out.push({ id: `terrain-${t}`, label: TERRAIN_LABEL[t], clear: { terrain: f.terrain.filter((x) => x !== t) } });
  for (const r of f.ratings) out.push({ id: `rating-${r}`, label: RATING_LABEL[r], clear: { ratings: f.ratings.filter((x) => x !== r) } });
  if (f.offline) out.push({ id: 'offline', label: 'Hors ligne', clear: { offline: false } });
  if (f.trip !== 'any') out.push({ id: 'trip', label: TRIP_SCOPE_LABEL[f.trip], clear: { trip: 'any' } });
  return out;
}

// Nombre de familles de critères actives : plusieurs véhicules, difficultés ou types de terrain n'en font qu'une.
export const activeCount = (f: TraceFilter): number =>
  (f.query.trim() ? 1 : 0) +
  (f.activities.length > 0 ? 1 : 0) +
  (f.period !== 'all' ? 1 : 0) +
  (f.from || f.to ? 1 : 0) +
  (f.minKm !== null || f.maxKm !== null ? 1 : 0) +
  (f.minAscentM !== null ? 1 : 0) +
  (f.terrain.length > 0 ? 1 : 0) +
  (f.ratings.length > 0 ? 1 : 0) +
  (f.offline ? 1 : 0) +
  (f.trip !== 'any' ? 1 : 0);

const RANK: Record<Rating, number> = { easy: 0, medium: 1, hard: 2, extreme: 3 };

// Ce qui correspond aux critères, dans l'ordre d'origine.
export function filterOnly<T>(items: readonly T[], filter: TraceFilter, facts: (item: T) => Facts, now = Date.now()): T[] {
  const words = normalize(filter.query).split(/\s+/).filter(Boolean);
  const since = filter.period === 'all' ? null : now - PERIOD_DAYS[filter.period] * DAY_MS;
  const from = dayStart(filter.from);
  const until = dayStart(filter.to);

  const kept = items.filter((item) => {
    const f = facts(item);
    if (filter.activities.length > 0 && !filter.activities.includes(f.activity)) return false;
    if (since !== null && f.at < since) return false;
    if (from !== null && f.at < from) return false;
    if (until !== null && f.at >= until + DAY_MS) return false;
    if (filter.ratings.length > 0 && (f.rating === null || !filter.ratings.includes(f.rating))) return false;
    if (filter.minKm !== null && f.distanceM < filter.minKm * 1000) return false;
    if (filter.maxKm !== null && f.distanceM > filter.maxKm * 1000) return false;
    if (filter.minAscentM !== null && (f.ascentM === undefined || f.ascentM === null || f.ascentM < filter.minAscentM)) return false;
    if (filter.terrain.length > 0 && (f.terrain === undefined || f.terrain === null || !filter.terrain.includes(terrainClassOf(f.terrain)))) return false;
    if (filter.offline && f.offline !== true) return false;
    if (filter.trip === 'in' && f.inTrip !== true) return false;
    if (filter.trip === 'out' && f.inTrip === true) return false;
    if (words.length > 0) {
      const haystack = normalize(`${f.name} ${f.text ?? ''}`);
      if (!words.every((word) => haystack.includes(word))) return false;
    }
    return true;
  });
  return kept;
}

// Même sélection, triée selon le critère choisi.
export function filterItems<T>(items: readonly T[], filter: TraceFilter, facts: (item: T) => Facts, now = Date.now()): T[] {
  const kept = filterOnly(items, filter, facts, now);

  const byName = (a: Facts, b: Facts) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' });
  const rank = (f: Facts) => (f.rating === null ? -1 : RANK[f.rating]);
  const order: Record<SortKey, (a: Facts, b: Facts) => number> = {
    recent: (a, b) => b.at - a.at,
    oldest: (a, b) => a.at - b.at,
    distance: (a, b) => b.distanceM - a.distanceM,
    shortest: (a, b) => a.distanceM - b.distanceM,
    ascent: (a, b) => (b.ascentM ?? -1) - (a.ascentM ?? -1),
    name: byName,
    nameDesc: (a, b) => byName(b, a),
    rating: (a, b) => rank(b) - rank(a) || b.at - a.at,
  };
  return kept.sort((a, b) => order[filter.sort](facts(a), facts(b)));
}

export interface Group<T> {
  key: string;
  label: string;
  items: T[];
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// Regroupe une liste déjà triée : chaque groupe garde l'ordre du tri ; les groupes suivent un ordre naturel (mois récents d'abord, difficiles d'abord).
export function groupItems<T>(items: readonly T[], group: GroupKey, facts: (item: T) => Facts): Group<T>[] {
  if (group === 'none') return items.length > 0 ? [{ key: 'all', label: '', items: [...items] }] : [];

  const buckets = new Map<string, Group<T> & { order: number }>();
  for (const item of items) {
    const f = facts(item);
    let key: string;
    let label: string;
    let order: number;
    if (group === 'activity') {
      key = f.activity;
      label = ACTIVITY_INFO[f.activity].label;
      order = ACTIVITIES.indexOf(f.activity);
    } else if (group === 'rating') {
      key = f.rating ?? 'none';
      label = f.rating ? RATING_LABEL[f.rating] : 'Difficulté non relevée';
      order = f.rating ? RATING_ORDER.length - 1 - RATING_ORDER.indexOf(f.rating) : RATING_ORDER.length;
    } else {
      const date = new Date(f.at);
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      label = capitalize(date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
      order = -(date.getFullYear() * 12 + date.getMonth());
    }
    const bucket = buckets.get(key) ?? { key, label, items: [], order };
    bucket.items.push(item);
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.order - b.order).map(({ key, label, items: list }) => ({ key, label, items: list }));
}
