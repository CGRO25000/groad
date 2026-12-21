import { beforeEach, describe, expect, it } from 'vitest';
import { usePoiMapStore } from './poiMapStore';

const found = (id: string) => ({ id, kind: 'fuel' as const, name: id, lngLat: [7, 47] as [number, number] });

describe('lieux affichés sur la carte', () => {
  beforeEach(() => usePoiMapStore.setState({ results: [], target: null, focus: null, finderOpen: false }));

  it('garde les résultats et leur cible, et les efface ensemble', () => {
    usePoiMapStore.getState().setResults([found('a')], { routeId: 'r1' });
    expect(usePoiMapStore.getState()).toMatchObject({ results: [{ id: 'a' }], target: { routeId: 'r1' } });
    usePoiMapStore.getState().setResults([], { routeId: 'r1' });
    expect(usePoiMapStore.getState()).toMatchObject({ results: [], target: null });
  });

  it('referme la fiche d’un résultat quand les résultats changent, pas celle d’un point du parcours', () => {
    usePoiMapStore.getState().setResults([found('a')], { editor: true });
    usePoiMapStore.getState().setFocus({ origin: 'result', id: 'a' });
    usePoiMapStore.getState().setResults([found('b')], { editor: true });
    expect(usePoiMapStore.getState().focus).toBeNull();

    const poi = { id: 'p', kind: 'fuel' as const, name: 'p', lngLat: [7, 47] as [number, number] };
    usePoiMapStore.getState().setFocus({ origin: 'saved', poi, routeId: 'r1' });
    usePoiMapStore.getState().setResults([], null);
    expect(usePoiMapStore.getState().focus).toMatchObject({ origin: 'saved' });
  });
});
