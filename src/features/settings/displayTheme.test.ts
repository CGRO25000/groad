import { describe, expect, it } from 'vitest';
import { chooseTheme, isNightAt } from './displayTheme';

// Bienne, 21 juin : soleil couché vers 19 h 30 UTC, levé vers 3 h 45 UTC.
const BIENNE: [number, number] = [47.14, 7.25];

describe('thème automatique', () => {
  it('distingue le jour de la nuit selon la date et le lieu', () => {
    expect(isNightAt(Date.UTC(2025, 5, 21, 10, 0), ...BIENNE)).toBe(false);
    expect(isNightAt(Date.UTC(2025, 5, 21, 19, 35), ...BIENNE)).toBe(false);
    expect(isNightAt(Date.UTC(2025, 5, 21, 20, 30), ...BIENNE)).toBe(true);
    expect(isNightAt(Date.UTC(2025, 11, 21, 17, 0), ...BIENNE)).toBe(true);
    expect(isNightAt(Date.UTC(2025, 11, 21, 11, 0), ...BIENNE)).toBe(false);
  });

  it('ne change le thème que si le réglage est actif et qu\u2019il fait nuit', () => {
    expect(chooseTheme('light', true, true)).toBe('night');
    expect(chooseTheme('light', true, false)).toBe('light');
    expect(chooseTheme('dark', false, true)).toBe('dark');
    expect(chooseTheme('night', true, false)).toBe('night');
  });
});
