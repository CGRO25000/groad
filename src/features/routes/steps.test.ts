import { describe, expect, it } from 'vitest';
import { pointKey } from '@/features/routing/path';
import type { LngLat } from '@/lib/geo';
import { labelsFromSteps, stepIndexes, stepNamesOf } from './steps';

const points: LngLat[] = [[7, 47], [7.1, 47.1], [7.2, 47.2], [7.3, 47.3]];

describe('étapes d’un parcours', () => {
  it('désigne les points entre le départ et l’arrivée', () => {
    expect(stepIndexes(0, false)).toEqual([]);
    expect(stepIndexes(2, false)).toEqual([]);
    expect(stepIndexes(4, false)).toEqual([1, 2]);
    // Sur une boucle, l'arrivée est le départ : tous les autres points sont des étapes.
    expect(stepIndexes(4, true)).toEqual([1, 2, 3]);
  });

  it('mémorise les noms des étapes dans l’ordre et les restitue à l’éditeur', () => {
    const labels = { [pointKey(points[2])]: 'Col de la Croix' };
    const names = stepNamesOf(points, false, labels);
    expect(names).toEqual([null, 'Col de la Croix']);
    expect(labelsFromSteps(points, false, names)).toEqual(labels);
  });

  it('ne garde rien quand aucune étape n’est nommée', () => {
    expect(stepNamesOf(points, false, {})).toBeUndefined();
    expect(labelsFromSteps(points, false, undefined)).toEqual({});
  });
});
