import { describe, expect, it } from 'vitest';
import { activeCount, criteria, filterItems, filterOnly, groupItems, NO_FILTER, terrainClassOf, type Facts, type TraceFilter } from './filter';

const NOW = new Date(2026, 5, 15, 12).getTime();
const DAY = 86_400_000;

const mk = (name: string, patch: Partial<Facts> = {}): Facts => ({ name, activity: 'moto', distanceM: 50_000, at: NOW - DAY, rating: 'medium', ...patch });
const items: Facts[] = [
  mk('Col du Jura', { distanceM: 90_000, ascentM: 1800, terrain: 0.1, at: new Date(2026, 5, 10).getTime(), offline: true, text: 'Faire le plein à Saint-Cergue', inTrip: true }),
  mk('Boucle des lacs', { activity: '4x4', distanceM: 25_000, ascentM: 400, terrain: 0.45, at: new Date(2026, 4, 2).getTime(), rating: 'easy' }),
  mk('Traversée du Valais', { distanceM: 160_000, ascentM: 3200, terrain: 0.8, at: new Date(2026, 4, 20).getTime(), rating: 'hard', inTrip: true }),
  mk('Sentier du Doubs', { activity: 'vtt', distanceM: 12_000, ascentM: null, terrain: null, at: new Date(2026, 2, 5).getTime(), rating: null }),
];
const run = (patch: Partial<TraceFilter>) => filterItems(items, { ...NO_FILTER, ...patch }, (x) => x, NOW).map((x) => x.name);

describe('filtres de distance, dénivelé et terrain', () => {
  it('borne la distance en kilomètres', () => {
    expect(run({ minKm: 50 })).toEqual(['Col du Jura', 'Traversée du Valais']);
    expect(run({ maxKm: 25 })).toEqual(['Boucle des lacs', 'Sentier du Doubs']);
    expect(run({ minKm: 20, maxKm: 100 })).toEqual(['Col du Jura', 'Boucle des lacs']);
  });

  it('exige un dénivelé connu et suffisant', () => {
    expect(run({ minAscentM: 1000 })).toEqual(['Col du Jura', 'Traversée du Valais']);
    expect(run({ minAscentM: 0 })).toHaveLength(3);
  });

  it('classe le terrain et écarte ce dont la répartition est inconnue', () => {
    expect(terrainClassOf(0.1)).toBe('road');
    expect(terrainClassOf(0.3)).toBe('mixed');
    expect(terrainClassOf(0.6)).toBe('offroad');
    expect(run({ terrain: ['road'] })).toEqual(['Col du Jura']);
    expect(run({ terrain: ['mixed', 'offroad'] })).toEqual(['Traversée du Valais', 'Boucle des lacs']);
  });
});

describe('filtres de date, de disponibilité et de voyage', () => {
  it('garde la plage de dates, bornes incluses', () => {
    expect(run({ from: '2026-05-02', to: '2026-05-20' })).toEqual(['Traversée du Valais', 'Boucle des lacs']);
    expect(run({ from: '2026-06-01' })).toEqual(['Col du Jura']);
    expect(run({ to: '2026-03-05' })).toEqual(['Sentier du Doubs']);
    expect(run({ from: 'pas une date' })).toHaveLength(4);
  });

  it('ne garde que ce qui est téléchargé hors ligne', () => {
    expect(run({ offline: true })).toEqual(['Col du Jura']);
  });

  it('sépare ce qui sert à un voyage de ce qui n’y est pas', () => {
    expect(run({ trip: 'in' })).toEqual(['Col du Jura', 'Traversée du Valais']);
    expect(run({ trip: 'out' })).toEqual(['Boucle des lacs', 'Sentier du Doubs']);
  });

  it('cherche aussi dans les notes, les lieux et les voyages', () => {
    expect(run({ query: 'cergue' })).toEqual(['Col du Jura']);
    expect(run({ query: 'plein jura' })).toEqual(['Col du Jura']);
    expect(run({ query: 'doubs cergue' })).toEqual([]);
  });
});

describe('tri', () => {
  it('propose les deux sens et le dénivelé', () => {
    expect(run({ sort: 'oldest' })[0]).toBe('Sentier du Doubs');
    expect(run({ sort: 'shortest' })[0]).toBe('Sentier du Doubs');
    expect(run({ sort: 'distance' })[0]).toBe('Traversée du Valais');
    expect(run({ sort: 'ascent' }).slice(0, 2)).toEqual(['Traversée du Valais', 'Col du Jura']);
    expect(run({ sort: 'ascent' }).at(-1)).toBe('Sentier du Doubs');
    expect(run({ sort: 'nameDesc' })[0]).toBe('Traversée du Valais');
  });

  it('met les plus difficiles d’abord, puis les parcours sans difficulté relevée', () => {
    expect(run({ sort: 'rating' })).toEqual(['Traversée du Valais', 'Col du Jura', 'Boucle des lacs', 'Sentier du Doubs']);
  });

  it('filterOnly garde l’ordre d’origine', () => {
    expect(filterOnly(items, { ...NO_FILTER, sort: 'name', minKm: 20 }, (x) => x, NOW).map((x) => x.name)).toEqual(['Col du Jura', 'Boucle des lacs', 'Traversée du Valais']);
  });
});

describe('regroupement', () => {
  const sorted = filterItems(items, NO_FILTER, (x) => x, NOW);

  it('ne fait qu’un groupe sans regroupement', () => {
    expect(groupItems(sorted, 'none', (x) => x)).toEqual([{ key: 'all', label: '', items: sorted }]);
    expect(groupItems([], 'none', (x) => x)).toEqual([]);
  });

  it('regroupe par mois, du plus récent au plus ancien, en gardant l’ordre du tri', () => {
    const groups = groupItems(sorted, 'month', (x) => x);
    expect(groups.map((g) => g.key)).toEqual(['2026-06', '2026-05', '2026-03']);
    expect(groups[0].label).toMatch(/^Juin 2026$/);
    expect(groups[1].items.map((x) => x.name)).toEqual(['Traversée du Valais', 'Boucle des lacs']);
  });

  it('regroupe par véhicule dans l’ordre habituel', () => {
    expect(groupItems(sorted, 'activity', (x) => x).map((g) => g.label)).toEqual(['Voiture', 'Moto', 'Vélo']);
  });

  it('regroupe par difficulté, des plus difficiles aux parcours sans relevé', () => {
    expect(groupItems(sorted, 'rating', (x) => x).map((g) => g.label)).toEqual(['Difficile', 'Moyen', 'Facile', 'Difficulté non relevée']);
  });
});

describe('critères actifs', () => {
  it('résume chaque critère et dit comment le retirer', () => {
    const filter: TraceFilter = { ...NO_FILTER, query: ' col ', activities: ['moto', '4x4'], minKm: 20, maxKm: null, offline: true, trip: 'out', from: '2026-05-01', to: null, terrain: ['mixed'] };
    const list = criteria(filter);
    expect(list.map((c) => c.id)).toEqual(['query', 'activity-moto', 'activity-4x4', 'dates', 'distance', 'terrain-mixed', 'offline', 'trip']);
    expect(list.find((c) => c.id === 'distance')?.label).toBe('Au moins 20 km');
    expect(list.find((c) => c.id === 'trip')?.label).toBe('Hors voyage');
    expect(list.find((c) => c.id === 'activity-moto')?.clear).toEqual({ activities: ['4x4'] });
    expect({ ...filter, ...list.find((c) => c.id === 'dates')!.clear }.from).toBeNull();
  });

  it('compte une famille de choix une seule fois', () => {
    expect(activeCount(NO_FILTER)).toBe(0);
    expect(activeCount({ ...NO_FILTER, sort: 'ascent', group: 'month' })).toBe(0);
    expect(activeCount({ ...NO_FILTER, activities: ['moto', 'vtt'], terrain: ['road', 'mixed'], minKm: 5, maxKm: 9, from: '2026-01-01', to: '2026-02-01' })).toBe(4);
  });
});
