import { describe, expect, it } from 'vitest';
import { computeTrackStats, trackLines } from './stats';
import type { TrackPoint } from './types';

// Un point toutes les 5 s, 10 m vers l'est (2 m/s), à latitude constante.
const M_PER_DEG_LNG = 111_195 * Math.cos((47 * Math.PI) / 180);
const point = (i: number, ele: number | null = 500, speedMs = 2, t0 = 0): TrackPoint => [
  7 + (i * 5 * speedMs) / M_PER_DEG_LNG,
  47,
  ele,
  t0 + i * 5000,
];

describe('trackLines', () => {
  it('coupe la ligne aux indices de rupture', () => {
    const pts = [0, 1, 2, 3, 4].map((i) => point(i));
    const lines = trackLines(pts, [3]);
    expect(lines.map((l) => l.length)).toEqual([3, 2]);
  });

  it('renvoie une seule ligne sans rupture, et aucune sans point', () => {
    expect(trackLines([point(0), point(1)], [])).toHaveLength(1);
    expect(trackLines([], [])).toEqual([]);
  });
});

describe('computeTrackStats', () => {
  it('mesure distance, durée, temps de déplacement et vitesses', () => {
    const pts = Array.from({ length: 21 }, (_, i) => point(i));
    const stats = computeTrackStats(pts, []);
    expect(stats.distanceM).toBeCloseTo(200, 0);
    expect(stats.durationS).toBe(100);
    expect(stats.movingS).toBe(100);
    expect(stats.avgSpeedMs).toBeCloseTo(2, 1);
    expect(stats.maxSpeedMs).toBeCloseTo(2, 1);
  });

  it('ne compte pas la distance ni le temps à travers une coupure', () => {
    const before = [0, 1, 2].map((i) => point(i));
    // Reprise 10 minutes plus tard, 1 km plus loin.
    const after = [0, 1, 2].map((i) => {
      const p = point(i, 500, 2, 600_000);
      return [p[0] + 0.015, p[1], p[2], p[3]] as TrackPoint;
    });
    const stats = computeTrackStats([...before, ...after], [3]);
    expect(stats.distanceM).toBeCloseTo(40, 0);
    expect(stats.durationS).toBe(20);
  });

  it('ne compte pas comme déplacement un arrêt avec dérive GPS', () => {
    const still = Array.from({ length: 10 }, (_, i): TrackPoint => [7 + (i % 2) * 0.000001, 47, 500, i * 5000]);
    const stats = computeTrackStats(still, []);
    expect(stats.movingS).toBe(0);
    expect(stats.avgSpeedMs).toBeNull();
  });

  it('cumule la dénivelée en ignorant le bruit', () => {
    const climb = Array.from({ length: 30 }, (_, i) => point(i, 500 + i * 2 + (i % 2 ? 0.5 : -0.5)));
    const stats = computeTrackStats(climb, []);
    expect(stats.ascentM).toBeGreaterThan(40);
    expect(stats.ascentM).toBeLessThan(70);
    expect(stats.descentM).toBe(0);
  });

  it('laisse la dénivelée vide sans altitudes fiables', () => {
    const pts = Array.from({ length: 10 }, (_, i) => point(i, null));
    expect(computeTrackStats(pts, []).ascentM).toBeNull();
  });

  it('gère une trace vide', () => {
    expect(computeTrackStats([], [])).toMatchObject({ distanceM: 0, durationS: 0, avgSpeedMs: null, ascentM: null });
  });
});
