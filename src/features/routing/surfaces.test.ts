import { describe, expect, it } from 'vitest';
import { addToSplit, coarseOf, emptySplit, kindsIn, splitTotalM, sumSplits, terrainM } from './surfaces';

describe('répartition par type de voie', () => {
  it('additionne et compte les types fins sans toucher aux anciens parcours', () => {
    const legacy = { road: 100, track: 300, path: 0 };
    expect(splitTotalM(legacy)).toBe(400);
    expect(terrainM(legacy)).toBe(300);

    const split = emptySplit();
    addToSplit(split, 'gravel', 200);
    addToSplit(split, 'cobble', 50);
    addToSplit(split, 'road', 100);
    expect(split).toEqual({ road: 100, track: 0, path: 0, gravel: 200, cobble: 50 });
    expect(splitTotalM(split)).toBe(350);
    // Les pavés sont revêtus : seuls le gravier compte comme terrain.
    expect(terrainM(split)).toBe(200);
    expect(kindsIn(split)).toEqual(['road', 'cobble', 'gravel']);
  });

  it('additionne deux répartitions dont une ancienne', () => {
    const sum = sumSplits({ road: 100, track: 300, path: 0 }, { road: 10, track: 0, path: 5, rough: 40 });
    expect(sum).toEqual({ road: 110, track: 300, path: 5, rough: 40 });
    expect(sumSplits({ road: 1, track: 2, path: 3 }, { road: 1, track: 2, path: 3 })).toEqual({ road: 2, track: 4, path: 6 });
  });

  it('ramène chaque type aux trois d’origine pour les annonces', () => {
    expect(['road', 'cobble', 'gravel', 'track', 'rough', 'path'].map((kind) => coarseOf(kind as Parameters<typeof coarseOf>[0]))).toEqual([
      'road',
      'road',
      'track',
      'track',
      'track',
      'path',
    ]);
  });
});
