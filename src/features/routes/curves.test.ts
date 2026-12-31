import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { curviness, curvinessLabel } from './curves';

const KM = 1 / 111.195;
// Tracé en lacets : le long de l'axe est, il oscille de part et d'autre.
const zigzag = (km: number, amplitudeKm: number, periodKm: number): LngLat[] =>
  Array.from({ length: Math.round(km * 20) + 1 }, (_, i) => {
    const x = i / 20;
    return [7 + (x * KM) / Math.cos((47 * Math.PI) / 180), 47 + amplitudeKm * KM * Math.sin((2 * Math.PI * x) / periodKm)] as LngLat;
  });

describe('sinuosité d’un tracé', () => {
  it('une ligne droite ne tourne pas', () => {
    const result = curviness(zigzag(10, 0, 1))!;
    expect(result.degPerKm).toBeLessThan(1);
    expect(result.label).toBe('Plutôt droite');
  });

  it('plus un tracé serpente, plus la mesure monte', () => {
    const gentle = curviness(zigzag(10, 0.15, 3))!;
    const winding = curviness(zigzag(10, 0.15, 0.8))!;
    expect(winding.degPerKm).toBeGreaterThan(gentle.degPerKm);
    expect(winding.degPerKm).toBeGreaterThan(100);
  });

  it('refuse de mesurer un tracé trop court', () => {
    expect(curviness(zigzag(0.5, 0.02, 0.2))).toBeNull();
    expect(curviness([[7, 47], [7.01, 47]])).toBeNull();
  });

  it('range les mesures en quatre niveaux', () => {
    expect([10, 60, 150, 400].map(curvinessLabel)).toEqual(['Plutôt droite', 'Quelques virages', 'Sinueuse', 'Très sinueuse']);
  });
});
