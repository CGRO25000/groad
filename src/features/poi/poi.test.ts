import { describe, expect, it } from 'vitest';
import { tilesNearLine, tileX, tileY } from '@/features/offline/tiles';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { locatePois } from './poiPosition';
import { sortByDistance } from './poiQuery';
import { kindOfPoiClass, MAX_SEARCH_TILES, POI_ZOOM } from './poiTiles';

const KM = 1 / 111.195;

describe('catégories de la couche « lieux » des tuiles', () => {
  it('reconnaît les lieux courants', () => {
    expect(kindOfPoiClass('fuel', 'fuel')).toBe('fuel');
    expect(kindOfPoiClass('cafe', 'cafe')).toBe('food');
    expect(kindOfPoiClass('beer', 'pub')).toBe('food');
    expect(kindOfPoiClass('grocery', 'supermarket')).toBe('shop');
    expect(kindOfPoiClass('shop', 'convenience')).toBe('shop');
    expect(kindOfPoiClass('drinking_water', 'drinking_water')).toBe('water');
    expect(kindOfPoiClass('campsite', 'camp_site')).toBe('camp');
    expect(kindOfPoiClass('lodging', 'chalet')).toBe('lodging');
    expect(kindOfPoiClass('attraction', 'viewpoint')).toBe('view');
    expect(kindOfPoiClass('attraction', 'attraction')).toBe('visit');
    expect(kindOfPoiClass('castle', 'castle')).toBe('visit');
    expect(kindOfPoiClass('parking', 'parking')).toBe('parking');
  });

  it('ignore le reste, dont les bornes de recharge et les parkings vélo', () => {
    expect(kindOfPoiClass('fuel', 'charging_station')).toBeNull();
    expect(kindOfPoiClass('bicycle_parking', 'bicycle_parking')).toBeNull();
    expect(kindOfPoiClass('shop', 'hairdresser')).toBeNull();
    expect(kindOfPoiClass('waste_basket', 'waste_basket')).toBeNull();
    expect(kindOfPoiClass('', '')).toBeNull();
  });
});

describe('tuiles à lire', () => {
  it('place les coordonnées dans la bonne tuile', () => {
    // Le méridien d'origine et l'équateur sont à la jonction des quatre tuiles centrales.
    expect(tileX(0.0001, 14)).toBe(8192);
    expect(tileX(-0.0001, 14)).toBe(8191);
    expect(tileY(-0.0001, 14)).toBe(8192);
    // Tuile 14/8515/5749 servie par OpenFreeMap pour la région de Sonceboz (7,1 °E, 47,2 °N).
    expect(tileX(7.1, 14)).toBe(8515);
    expect(tileY(47.2, 14)).toBe(5749);
  });

  it('couvre un couloir autour du tracé sans doublon', () => {
    // 5 km vers l'est : quelques tuiles de 1,6 km, dans un couloir de 1 km de chaque côté.
    const line: LngLat[] = [[7, 47], [7 + 5 / (111.195 * Math.cos((47 * Math.PI) / 180)), 47]];
    const tiles = tilesNearLine(line, 1000, POI_ZOOM);
    expect(tiles.length).toBeGreaterThanOrEqual(6);
    expect(tiles.length).toBeLessThan(30);
    expect(new Set(tiles.map((t) => `${t.x}/${t.y}`)).size).toBe(tiles.length);
    expect(tiles.every((t) => t.z === POI_ZOOM)).toBe(true);
  });

  it('un parcours de 100 km reste sous le plafond de la recherche', () => {
    const line: LngLat[] = [[7, 47], [7 + 100 / (111.195 * Math.cos((47 * Math.PI) / 180)), 47]];
    expect(tilesNearLine(line, 1000, POI_ZOOM).length).toBeLessThan(MAX_SEARCH_TILES);
  });

  it('arrête l’énumération au-delà de la limite demandée', () => {
    const line: LngLat[] = [[0, 47], [20, 47]];
    expect(tilesNearLine(line, 3000, POI_ZOOM, 50).length).toBe(51);
  });
});

describe('résultats', () => {
  it('trie par distance', () => {
    const sorted = sortByDistance(
      [
        { name: 'loin', lngLat: [7.3, 47.1] as LngLat },
        { name: 'près', lngLat: [7.101, 47.1] as LngLat },
      ],
      [7.1, 47.1],
    );
    expect(sorted.map((s) => s.name)).toEqual(['près', 'loin']);
    expect(sorted[0].distanceM).toBeLessThan(100);
  });
});

describe('position sur le parcours', () => {
  const route = {
    id: 'r',
    name: 'r',
    activity: '4x4',
    points: [
      [7, 47],
      [7, 47 + 10 * KM],
    ],
    closed: false,
    legs: [
      {
        coords: [
          [7, 47],
          [7, 47 + 10 * KM],
        ],
        split: null,
      },
    ],
    pois: [
      { id: 'b', kind: 'shop', name: 'B', lngLat: [7.002, 47 + 8 * KM] },
      { id: 'a', kind: 'fuel', name: 'A', lngLat: [7, 47 + 2 * KM] },
    ],
    stats: { distanceM: 10000, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 0 },
    profile: null,
    createdAt: 0,
    updatedAt: 0,
  } as unknown as Route;

  it('ordonne les lieux le long du tracé et mesure leur écart', () => {
    const [first, second] = locatePois(route);
    expect(first.name).toBe('A');
    expect(first.alongM).toBeCloseTo(2000, -1);
    expect(first.offM).toBeLessThan(5);
    expect(second.name).toBe('B');
    expect(second.alongM).toBeCloseTo(8000, -1);
    expect(second.offM).toBeGreaterThan(100);
  });
});
