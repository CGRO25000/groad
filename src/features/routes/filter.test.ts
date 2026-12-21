import { describe, expect, it } from 'vitest';
import { activeCount, filterItems, NO_FILTER, normalize, type Facts, type TraceFilter } from './filter';

const NOW = Date.UTC(2025, 5, 15);
const DAY = 86_400_000;

const items: Facts[] = [
  { name: 'Col de la Faucille', activity: 'moto', distanceM: 80_000, at: NOW - 2 * DAY, rating: 'medium' },
  { name: 'Écureuil du Jura', activity: '4x4', distanceM: 45_000, at: NOW - 20 * DAY, rating: 'hard' },
  { name: 'Boucle 10', activity: 'moto', distanceM: 120_000, at: NOW - 200 * DAY, rating: 'easy' },
  { name: 'Boucle 2', activity: 'vtt', distanceM: 20_000, at: NOW - 400 * DAY, rating: null },
];
const run = (patch: Partial<TraceFilter>) => filterItems(items, { ...NO_FILTER, ...patch }, (x) => x, NOW).map((x) => x.name);

describe('filterItems', () => {
  it('ne retire rien sans critère et trie du plus récent au plus ancien', () => {
    expect(run({})).toEqual(['Col de la Faucille', 'Écureuil du Jura', 'Boucle 10', 'Boucle 2']);
  });

  it('cherche dans le nom sans tenir compte des accents ni de la casse', () => {
    expect(run({ query: 'ecureuil' })).toEqual(['Écureuil du Jura']);
    expect(run({ query: 'COL faucille' })).toEqual(['Col de la Faucille']);
    expect(run({ query: 'zzz' })).toEqual([]);
  });

  it('filtre par véhicule', () => {
    expect(run({ activities: ['moto'] })).toEqual(['Col de la Faucille', 'Boucle 10']);
    expect(run({ activities: ['moto', 'vtt'] })).toHaveLength(3);
  });

  it('filtre par période', () => {
    expect(run({ period: 'week' })).toEqual(['Col de la Faucille']);
    expect(run({ period: 'month' })).toEqual(['Col de la Faucille', 'Écureuil du Jura']);
    expect(run({ period: 'year' })).toHaveLength(3);
  });

  it('filtre par difficulté et écarte ce qui n’a pas de difficulté relevée', () => {
    expect(run({ ratings: ['hard', 'easy'] })).toEqual(['Écureuil du Jura', 'Boucle 10']);
  });

  it('combine les critères', () => {
    expect(run({ activities: ['moto'], period: 'month' })).toEqual(['Col de la Faucille']);
  });

  it('trie par distance et par nom (ordre naturel)', () => {
    expect(run({ sort: 'distance' })[0]).toBe('Boucle 10');
    expect(run({ sort: 'name' })).toEqual(['Boucle 2', 'Boucle 10', 'Col de la Faucille', 'Écureuil du Jura']);
  });

  it('ne modifie pas la liste d’origine', () => {
    const before = items.map((i) => i.name);
    run({ sort: 'name' });
    expect(items.map((i) => i.name)).toEqual(before);
  });
});

describe('activeCount / normalize', () => {
  it('compte les critères actifs, sans le tri', () => {
    expect(activeCount(NO_FILTER)).toBe(0);
    expect(activeCount({ ...NO_FILTER, sort: 'name' })).toBe(0);
    expect(activeCount({ ...NO_FILTER, query: ' a ', period: 'week', ratings: ['easy'] })).toBe(3);
  });

  it('retire les accents', () => {
    expect(normalize('Été à Genève')).toBe('ete a geneve');
  });
});
