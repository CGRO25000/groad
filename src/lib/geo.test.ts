import { describe, expect, it } from 'vitest';
import { positionFeatures } from '@/features/gps/positionFeatures';
import { angleDiffDeg, bearingDeg, cardinal, circlePolygon, haversineM, type LngLat } from './geo';

describe('haversineM', () => {
  it('vaut 0 pour deux points identiques', () => {
    expect(haversineM([7.1, 47.2], [7.1, 47.2])).toBe(0);
  });

  it('mesure ~111,2 km pour un degré de latitude', () => {
    expect(haversineM([7, 47], [7, 48])).toBeCloseTo(111_195, -2);
  });
});

describe('bearingDeg / angleDiffDeg / cardinal', () => {
  it('donne les caps cardinaux', () => {
    expect(bearingDeg([7, 47], [7, 48])).toBeCloseTo(0, 5);
    expect(bearingDeg([7, 47], [8, 47])).toBeCloseTo(90, 0);
    expect(bearingDeg([7, 47], [7, 46])).toBeCloseTo(180, 5);
    expect(bearingDeg([7, 47], [6, 47])).toBeCloseTo(270, 0);
  });

  it('prend le chemin le plus court entre deux caps', () => {
    expect(angleDiffDeg(350, 10)).toBe(20);
    expect(angleDiffDeg(10, 350)).toBe(-20);
    expect(angleDiffDeg(90, 90)).toBe(0);
  });

  it('nomme les directions en français', () => {
    expect(cardinal(0)).toBe('N');
    expect(cardinal(44)).toBe('NE');
    expect(cardinal(270)).toBe('O');
    expect(cardinal(225)).toBe('SO');
    expect(cardinal(359)).toBe('N');
  });
});

describe('circlePolygon', () => {
  const center: LngLat = [7.1, 47.2];

  it('produit un anneau fermé', () => {
    const [ring] = circlePolygon(center, 100, 32).coordinates;
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[32]);
  });

  it.each([5, 80, 2500])('place chaque sommet à %i m du centre', (radius) => {
    const [ring] = circlePolygon(center, radius).coordinates;
    for (const point of ring) expect(haversineM(center, point as LngLat)).toBeCloseTo(radius, 0);
  });
});

describe('positionFeatures', () => {
  const fix = { lng: 7.1, lat: 47.2, accuracy: 12, altitude: null, heading: null, speed: null, timestamp: 0 };

  it('est vide sans position', () => {
    expect(positionFeatures(null, null).features).toHaveLength(0);
  });

  it('contient le cercle de précision et le point', () => {
    expect(positionFeatures(fix, null).features.map((f) => f.properties?.kind)).toEqual(['accuracy', 'position']);
  });

  it('signale la présence d’un cap', () => {
    const dot = positionFeatures(fix, 123).features[1];
    expect(dot.properties).toMatchObject({ heading: 123, hasHeading: true });
    expect(positionFeatures(fix, null).features[1].properties?.hasHeading).toBe(false);
  });
});
