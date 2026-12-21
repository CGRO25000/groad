import { describe, expect, it } from 'vitest';
import { haversineM } from '@/lib/geo';
import { adjustFactor, clampLoopKm, DEFAULT_FACTOR, isCloseEnough, LOOP_POINTS, loopWaypoints, pointsFor } from './loopPlan';

const START: [number, number] = [7.18, 47.2];

describe('pointsFor', () => {
  it('pose moins d\'étapes sur une courte boucle', () => {
    expect(pointsFor(8_000)).toBe(4);
    expect(pointsFor(30_000)).toBe(5);
    expect(pointsFor(120_000)).toBe(LOOP_POINTS);
    expect(loopWaypoints(START, 8_000, 0, DEFAULT_FACTOR, pointsFor(8_000))).toHaveLength(4);
  });
});

describe('loopWaypoints', () => {
  const points = loopWaypoints(START, 30_000, 90);

  it('commence au départ et donne le nombre de points voulu', () => {
    expect(points[0]).toEqual(START);
    expect(points).toHaveLength(LOOP_POINTS);
  });

  it('place les points sur un cercle dont le périmètre vaut la longueur voulue divisée par le facteur', () => {
    const polygon = points.reduce((sum, p, i) => sum + haversineM(p, points[(i + 1) % points.length]), 0);
    const circumference = 30_000 / DEFAULT_FACTOR;
    // Le polygone inscrit est un peu plus court que le cercle.
    expect(polygon).toBeGreaterThan(circumference * 0.9);
    expect(polygon).toBeLessThanOrEqual(circumference);
  });

  it('étend la boucle du côté du cap choisi', () => {
    const east = loopWaypoints(START, 30_000, 90);
    const far = Math.max(...east.map((p) => p[0]));
    expect(far).toBeGreaterThan(START[0]);
    expect(Math.min(...east.map((p) => p[0]))).toBeGreaterThanOrEqual(START[0] - 1e-6);
    const north = loopWaypoints(START, 30_000, 0);
    expect(Math.max(...north.map((p) => p[1]))).toBeGreaterThan(START[1]);
  });

  it('grandit avec la longueur voulue', () => {
    const spread = (m: number) => Math.max(...loopWaypoints(START, m, 45).map((p) => haversineM(START, p)));
    expect(spread(60_000)).toBeGreaterThan(spread(30_000) * 1.8);
  });
});

describe('ajustement', () => {
  it('augmente le facteur quand la boucle est trop longue, et inversement', () => {
    expect(adjustFactor(1.35, 40_000, 30_000)).toBeGreaterThan(1.35);
    expect(adjustFactor(1.35, 20_000, 30_000)).toBeLessThan(1.35);
    expect(adjustFactor(1.35, 30_000, 30_000)).toBeCloseTo(1.35, 10);
  });

  it('borne le facteur', () => {
    expect(adjustFactor(1.35, 1_000_000, 1000)).toBe(4);
    expect(adjustFactor(1.35, 1, 1000)).toBe(0.7);
    expect(adjustFactor(1.35, 0, 1000)).toBe(1.35);
  });

  it('accepte un écart de 12 %', () => {
    expect(isCloseEnough(33_000, 30_000)).toBe(true);
    expect(isCloseEnough(34_000, 30_000)).toBe(false);
    expect(isCloseEnough(27_000, 30_000)).toBe(true);
  });

  it('borne la distance saisie', () => {
    expect(clampLoopKm(0)).toBe(3);
    expect(clampLoopKm(12.4)).toBe(12);
    expect(clampLoopKm(9999)).toBe(500);
    expect(clampLoopKm(Number.NaN)).toBe(3);
  });
});
