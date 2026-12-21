import { describe, expect, it } from 'vitest';
import { averageGradePct, cumulativeAt, directBearing, summarizeElevations } from './measure';

describe('mesure sur la carte', () => {
  it('cumule les distances entre les points', () => {
    const cum = cumulativeAt([[7, 47], [7.01, 47], [7.02, 47]]);
    expect(cum[0]).toBe(0);
    expect(cum[1]).toBeGreaterThan(750);
    expect(cum[1]).toBeLessThan(800);
    expect(cum[2]).toBeCloseTo(cum[1] * 2, 0);
    expect(cumulativeAt([])).toEqual([0]);
  });

  it('résume le dénivelé en ignorant le bruit du relief', () => {
    const summary = summarizeElevations([1000, 1001, 1000.5, 1040, 1080, 1060, 1020])!;
    expect(summary.startM).toBe(1000);
    expect(summary.endM).toBe(1020);
    expect(summary.maxM).toBeGreaterThan(1050);
    expect(summary.ascentM).toBeGreaterThan(55);
    expect(summary.descentM).toBeGreaterThan(15);
    expect(summarizeElevations([1000])).toBeNull();
  });

  it('calcule la pente moyenne et le cap', () => {
    expect(averageGradePct(1000, 1000, 1080)).toBeCloseTo(8, 5);
    expect(averageGradePct(1000, 1080, 1000)).toBeCloseTo(-8, 5);
    expect(averageGradePct(2, 1000, 1010)).toBeNull();
    expect(directBearing([[7, 47], [7.1, 47]])).toBeCloseTo(90, 0);
    expect(directBearing([[7, 47], [7, 47.1], [7, 47.2]])).toBeNull();
  });
});
