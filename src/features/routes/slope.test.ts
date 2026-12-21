import { describe, expect, it } from 'vitest';
import { slopeBandIndex, slopeColor, slopeRuns, slopeSeries, SLOPE_BANDS } from './slope';

describe('pente du profil', () => {
  it('classe les pentes par niveau de montée', () => {
    expect(slopeBandIndex(-12)).toBe(0);
    expect(slopeBandIndex(2.9)).toBe(0);
    expect(slopeBandIndex(3)).toBe(1);
    expect(slopeBandIndex(8)).toBe(2);
    expect(slopeBandIndex(12)).toBe(3);
    expect(slopeBandIndex(17)).toBe(4);
    expect(slopeBandIndex(35)).toBe(5);
    expect(slopeColor(8)).toBe(SLOPE_BANDS[2].color);
  });

  it('mesure la pente sur une fenêtre', () => {
    // Montée régulière de 10 % : 10 m tous les 100 m.
    const dist = [0, 50, 100, 150, 200];
    const ele = [0, 5, 10, 15, 20];
    for (const s of slopeSeries(dist, ele, 120)) expect(s).toBeCloseTo(10, 5);
  });

  it('regroupe les échantillons de même niveau sans laisser de trou', () => {
    // 5 échantillons à plat puis 5 en montée à 12 %.
    const dist = Array.from({ length: 10 }, (_, i) => i * 50);
    const ele = dist.map((d) => (d < 250 ? 0 : (d - 250) * 0.12));
    const runs = slopeRuns(dist, ele, 60);
    expect(runs.length).toBeGreaterThanOrEqual(2);
    expect(runs[0].from).toBe(0);
    expect(runs[runs.length - 1].to).toBe(9);
    runs.slice(1).forEach((run, i) => expect(run.from).toBe(runs[i].to));
    expect(runs[0].band).toBe(0);
    expect(runs[runs.length - 1].band).toBeGreaterThanOrEqual(3);
  });
});
