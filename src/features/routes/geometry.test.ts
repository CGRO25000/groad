import { describe, expect, it } from 'vitest';
import { destinationPoint, haversineM, type LngLat } from '@/lib/geo';
import { boundsOf, chooseStepM, densify, pathLengthM, routeCoords } from './geometry';
import { computeStats, estimateDurationS, gainLoss, smooth } from './stats';

const start: LngLat = [7.1, 47.2];
const line = (...lengths: number[]): LngLat[] => {
  const pts: LngLat[] = [start];
  for (const l of lengths) pts.push(destinationPoint(pts[pts.length - 1], 90, l));
  return pts;
};

describe('geometry', () => {
  it('calcule la longueur d’un tracé', () => {
    expect(pathLengthM(line(1000, 500))).toBeCloseTo(1500, 0);
    expect(pathLengthM([start])).toBe(0);
  });

  it('ferme la boucle seulement à partir de trois points', () => {
    const three: LngLat[] = [start, [7.2, 47.2], [7.2, 47.3]];
    expect(routeCoords(three, true)).toHaveLength(4);
    expect(routeCoords(three, false)).toHaveLength(3);
    expect(routeCoords(three.slice(0, 2), true)).toHaveLength(2);
  });

  it('échantillonne à pas régulier et garde l’arrivée', () => {
    const { coords, dist } = densify(line(1000), 100);
    expect(dist.slice(0, 3)).toEqual([0, 100, 200]);
    expect(dist.at(-1)).toBeCloseTo(1000, 0);
    expect(haversineM(coords[0], coords[1])).toBeCloseTo(100, 0);
    expect(coords.at(-1)).toEqual(line(1000)[1]);
  });

  it('ne duplique pas l’arrivée quand elle tombe sur un pas', () => {
    const { dist } = densify(line(1000), 250);
    expect(dist).toHaveLength(5);
  });

  it('choisit un pas borné à 20 m minimum', () => {
    expect(chooseStepM(1000)).toBe(20);
    expect(chooseStepM(100_000)).toBe(200);
  });

  it('donne l’emprise d’un tracé', () => {
    expect(boundsOf([[1, 5], [3, 2], [2, 9]])).toEqual([[1, 2], [3, 9]]);
  });
});

describe('stats', () => {
  it('lisse sans changer la longueur', () => {
    expect(smooth([0, 10, 0], 1)).toEqual([5, 10 / 3, 5]);
  });

  it('cumule dénivelé positif et négatif au-delà du seuil', () => {
    expect(gainLoss([100, 110, 120, 110, 100])).toEqual({ ascent: 20, descent: 20 });
  });

  it('ignore les variations sous le seuil', () => {
    expect(gainLoss([100, 101, 100, 102, 101])).toEqual({ ascent: 0, descent: 0 });
  });

  it('estime la durée selon l’activité', () => {
    expect(estimateDurationS('4x4', 20_000, 500)).toBeCloseTo(3600);
    expect(estimateDurationS('rando', 4000, 600)).toBeCloseTo(7200);
  });

  it('calcule les statistiques avec et sans altitudes', () => {
    const pts = line(2000);
    const without = computeStats(pts, '4x4', null);
    expect(without.distanceM).toBeCloseTo(2000, 0);
    expect(without.ascentM).toBeNull();
    expect(without.maxEleM).toBeNull();

    const withEle = computeStats(pts, 'rando', [500, 520, 540, 560, 580, 600]);
    expect(withEle.minEleM).toBeGreaterThanOrEqual(500);
    expect(withEle.maxEleM).toBeLessThanOrEqual(600);
    expect(withEle.ascentM).toBeGreaterThan(70);
    expect(withEle.descentM).toBe(0);
  });
});
