import { describe, expect, it } from 'vitest';
import { parsePhoton } from './photon';

const feature = (properties: Record<string, string>, coordinates: number[] = [7.25, 47.14]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties,
});

describe('parsePhoton', () => {
  it('compose numéro et rue pour une adresse', () => {
    const [place] = parsePhoton({
      features: [feature({ housenumber: '12', street: 'Rue du Midi', postcode: '2500', city: 'Bienne', country: 'Suisse' })],
    });
    expect(place.label).toBe('12 Rue du Midi');
    expect(place.detail).toBe('2500 Bienne, Suisse');
    expect(place.lngLat).toEqual([7.25, 47.14]);
  });

  it('affiche le nom du lieu, avec sa rue en détail', () => {
    const [place] = parsePhoton({
      features: [feature({ name: 'Gare de Bienne', street: 'Place de la Gare', postcode: '2502', city: 'Bienne', country: 'Suisse' })],
    });
    expect(place.label).toBe('Gare de Bienne');
    expect(place.detail).toBe('Place de la Gare, 2502 Bienne, Suisse');
  });

  it('utilise la commune quand il n’y a ni nom ni rue', () => {
    const [place] = parsePhoton({ features: [feature({ city: 'Sonceboz', country: 'Suisse' })] });
    expect(place.label).toBe('Sonceboz');
  });

  it('ignore les résultats sans coordonnées ou sans libellé, et les doublons', () => {
    const places = parsePhoton({
      features: [
        { type: 'Feature', geometry: {}, properties: { name: 'Sans coordonnées' } },
        feature({}),
        feature({ name: 'Col', country: 'Suisse' }),
        feature({ name: 'Col', country: 'Suisse' }, [7.3, 47.2]),
      ],
    });
    expect(places).toHaveLength(1);
    expect(places[0].label).toBe('Col');
  });

  it('tolère une réponse inattendue', () => {
    expect(parsePhoton(null)).toEqual([]);
    expect(parsePhoton({})).toEqual([]);
  });
});
