import { describe, expect, it } from 'vitest';
import { destinationPoint } from '@/lib/geo';
import { DEFAULT_FILTER, evaluateFix, isBetterStart, nextHeading } from './filter';
import type { Fix } from './gpsStore';

const origin: [number, number] = [7.1, 47.2];

const fix = (over: Partial<Fix> & { t: number }): Fix => ({
  lng: origin[0],
  lat: origin[1],
  accuracy: 5,
  altitude: null,
  heading: null,
  speed: null,
  timestamp: over.t * 1000,
  ...over,
});

const at = (distanceM: number, bearing: number, t: number, over: Partial<Fix> = {}): Fix => {
  const [lng, lat] = destinationPoint(origin, bearing, distanceM);
  return fix({ lng, lat, t, ...over });
};

describe('evaluateFix', () => {
  it('accepte la première position précise', () => {
    expect(evaluateFix(null, fix({ t: 0 })).accepted).toBe(true);
  });

  it('rejette une position trop imprécise', () => {
    expect(evaluateFix(null, fix({ t: 0, accuracy: DEFAULT_FILTER.maxAccuracyM + 1 })).accepted).toBe(false);
  });

  it('rejette un saut aberrant', () => {
    const decision = evaluateFix(fix({ t: 0 }), at(5000, 90, 5));
    expect(decision.accepted).toBe(false);
  });

  it('rejette un horodatage non croissant', () => {
    expect(evaluateFix(fix({ t: 10 }), at(50, 0, 10)).accepted).toBe(false);
    expect(evaluateFix(fix({ t: 10 }), at(50, 0, 9)).accepted).toBe(false);
  });

  it('ignore la dérive à l’arrêt', () => {
    const decision = evaluateFix(fix({ t: 0 }), at(1, 45, 1));
    expect(decision.accepted).toBe(false);
    expect(decision.speedMs).toBe(0);
  });

  it('mesure la distance, la vitesse déduite et le cap en mouvement', () => {
    const decision = evaluateFix(fix({ t: 0 }), at(100, 90, 10));
    expect(decision.accepted).toBe(true);
    expect(decision.distanceM).toBeCloseTo(100, 0);
    expect(decision.speedMs).toBeCloseTo(10, 0);
    expect(decision.bearing).toBeCloseTo(90, 0);
  });

  it('préfère la vitesse fournie par le GPS', () => {
    const decision = evaluateFix(fix({ t: 0 }), at(100, 90, 10, { speed: 12 }));
    expect(decision.speedMs).toBe(12);
  });
});

describe('nextHeading', () => {
  const moving = { accepted: true, distanceM: 50, speedMs: 8, bearing: 80 };

  it('garde le dernier cap quand on est à l’arrêt', () => {
    expect(nextHeading(123, fix({ t: 0 }), { ...moving, speedMs: 0 })).toBe(123);
  });

  it('prend le cap mesuré au premier mouvement', () => {
    expect(nextHeading(null, fix({ t: 0, heading: 200 }), moving)).toBe(200);
    expect(nextHeading(null, fix({ t: 0 }), moving)).toBe(80);
  });

  it('lisse en passant par le plus court chemin', () => {
    const result = nextHeading(350, fix({ t: 0, heading: 10 }), moving, 0.5)!;
    expect(result).toBeCloseTo(0, 5);
  });
});

describe('isBetterStart', () => {
  it('accepte une position rapide tant que rien de mieux n’est connu', () => {
    expect(isBetterStart(null, fix({ t: 0, accuracy: 1500 }))).toBe(true);
    expect(isBetterStart(fix({ t: 0, accuracy: 800 }), fix({ t: 1, accuracy: 20 }))).toBe(true);
  });

  it('ne remplace pas une position plus précise', () => {
    expect(isBetterStart(fix({ t: 0, accuracy: 8 }), fix({ t: 1, accuracy: 1500 }))).toBe(false);
  });
});
