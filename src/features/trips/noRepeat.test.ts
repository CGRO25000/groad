import { describe, expect, it } from 'vitest';
import { haversineM, type LngLat } from '@/lib/geo';
import { nogosFor, overlapRanges, repeatedM, RoadIndex, sampleAlong } from './noRepeat';

// Ligne droite vers l'est à la latitude 47 : 0,01° de longitude ≈ 758 m.
const east = (fromLng: number, toLng: number, lat = 47, steps = 40): LngLat[] =>
  Array.from({ length: steps + 1 }, (_, i) => [fromLng + ((toLng - fromLng) * i) / steps, lat] as LngLat);

describe('sampleAlong', () => {
  it('échantillonne une ligne à pas régulier, extrémités comprises', () => {
    const line = east(7, 7.1);
    const { points, along, totalM } = sampleAlong(line, 100);
    expect(totalM).toBeGreaterThan(7000);
    expect(points[0]).toEqual(line[0]);
    expect(points[points.length - 1]).toEqual(line[line.length - 1]);
    expect(along[1]).toBe(100);
  });
});

describe('RoadIndex', () => {
  it('reconnaît les points tout près d’une route déjà ajoutée', () => {
    const index = new RoadIndex();
    index.add(east(7, 7.1));
    expect(index.near([7.05, 47])).toBe(true);
    expect(index.near([7.05, 47.0001])).toBe(true);
    expect(index.near([7.05, 47.005])).toBe(false);
  });
});

describe('overlapRanges', () => {
  const index = new RoadIndex();
  index.add(east(7, 7.1));

  it('relève un aller-retour sur la même route, sans les abords du départ et de l’arrivée', () => {
    const back = east(7.1, 7);
    const ranges = overlapRanges(back, index);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].fromM).toBeGreaterThanOrEqual(1400);
    expect(ranges[0].toM).toBeLessThanOrEqual(6100);
    expect(repeatedM(ranges)).toBeGreaterThan(4000);
  });

  it('ne signale pas une route parallèle', () => {
    expect(overlapRanges(east(7.1, 7, 47.01), index)).toEqual([]);
  });

  it('ignore un chevauchement plus court que le seuil', () => {
    const short: LngLat[] = [[7.02, 47.05], [7.02, 47.0], [7.027, 47.0], [7.027, 47.05]];
    expect(overlapRanges(short, index, 0, 600)).toEqual([]);
  });

  it('ne signale rien si les abords couvrent tout le tronçon', () => {
    expect(overlapRanges(east(7.1, 7), index, 9000)).toEqual([]);
  });
});

describe('nogosFor', () => {
  const line = east(7, 7.2, 47, 80);

  it('place des cercles sur la portion répétée', () => {
    const nogos = nogosFor(line, [{ fromM: 2000, toM: 5000 }]);
    expect(nogos.length).toBeGreaterThanOrEqual(5);
    for (const n of nogos) {
      expect(n.radiusM).toBeGreaterThanOrEqual(220);
      expect(Math.abs(n.lngLat[1] - 47)).toBeLessThan(1e-6);
    }
    expect(haversineM(nogos[0].lngLat, nogos[nogos.length - 1].lngLat)).toBeGreaterThan(2500);
  });

  it('se limite en nombre et élargit les cercles quand la portion est longue', () => {
    const nogos = nogosFor(line, [{ fromM: 500, toM: 14_000 }], 220, 20);
    expect(nogos.length).toBeLessThanOrEqual(20);
    expect(nogos[0].radiusM).toBeGreaterThan(220);
  });

  it('ne donne rien sans portion répétée', () => {
    expect(nogosFor(line, [])).toEqual([]);
  });
});
