import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { cumulativeM } from '@/lib/geo';
import { positionAt, readingAlong, SCENE_COLOR, sceneOf, timelineGradient } from './animation';
import type { Hourly } from './openMeteo';

const HOUR = 3_600_000;
const T0 = Date.UTC(2025, 5, 21, 8);

// Une prévision sur 4 heures, avec les valeurs voulues pour chacune.
const hourly = (code: number, tempC: number, precipMm = 0, windKmh = 10): Hourly => ({
  times: [T0, T0 + HOUR, T0 + 2 * HOUR, T0 + 3 * HOUR],
  tempC: [tempC, tempC, tempC, tempC],
  precipMm: [precipMm, precipMm, precipMm, precipMm],
  precipProb: [0, 0, 0, 0],
  windKmh: [windKmh, windKmh, windKmh, windKmh],
  gustKmh: [windKmh, windKmh, windKmh, windKmh],
  code: [code, code, code, code],
});

describe('météo le long du trajet', () => {
  const forecast = { hourly: [hourly(0, 10), hourly(63, 20, 2, 30)], distances: [0, 100_000] };

  it('mélange les deux points de prévision selon la distance', () => {
    const start = readingAlong(forecast, 0, T0)!;
    const middle = readingAlong(forecast, 50_000, T0)!;
    const end = readingAlong(forecast, 100_000, T0)!;
    expect([start.tempC, middle.tempC, end.tempC]).toEqual([10, 15, 20]);
    expect(middle.precipMm).toBe(1);
    expect(middle.windKmh).toBe(20);
    expect([start.code, end.code]).toEqual([0, 63]);
    // Au-delà du dernier point, la météo reste celle de l'arrivée.
    expect(readingAlong(forecast, 250_000, T0)!.tempC).toBe(20);
  });

  it('retombe sur le point qui a une prévision quand l’autre n’en a pas, et sur rien sinon', () => {
    const early = { hourly: [hourly(0, 10), hourly(63, 20)], distances: [0, 100_000] };
    // Le second point ne couvre que les premières heures : à 10 h plus tard, aucun n'a de prévision.
    expect(readingAlong(early, 40_000, T0 + 10 * HOUR)).toBeNull();
    expect(readingAlong({ hourly: [], distances: [] }, 0, T0)).toBeNull();
    const partial = { hourly: [hourly(0, 10), { ...hourly(63, 20), times: [T0 + 20 * HOUR, T0 + 21 * HOUR, T0 + 22 * HOUR, T0 + 23 * HOUR] }], distances: [0, 100_000] };
    expect(readingAlong(partial, 80_000, T0)!.tempC).toBe(10);
  });

  it('en tire la scène à dessiner', () => {
    const at = (code: number | null, precipMm: number | null = 0) => sceneOf({ tempC: 10, precipMm, precipProb: 0, windKmh: 5, gustKmh: 8, code });
    expect(at(0).kind).toBe('clear');
    expect(at(2).kind).toBe('partly');
    expect(at(3).kind).toBe('cloudy');
    expect(at(45).kind).toBe('fog');
    expect(at(63, 1).kind).toBe('rain');
    expect(at(81, 0).kind).toBe('rain');
    expect(at(75, 1).kind).toBe('snow');
    expect(at(96, 5)).toMatchObject({ kind: 'storm' });
    // La pluie mesurée l'emporte sur un ciel annoncé dégagé.
    expect(at(1, 0.6).kind).toBe('rain');
    expect(at(null, null).kind).toBe('cloudy');
    expect(sceneOf(null).kind).toBe('none');
    expect(at(63, 0.2).intensity).toBeLessThan(at(63, 4).intensity);
    expect(at(63, 40).intensity).toBe(1);
  });

  it('colore le trajet tranche par tranche', () => {
    const { css, kinds } = timelineGradient(forecast, 100_000, T0, 2 * HOUR, 10);
    expect(kinds).toHaveLength(10);
    expect(kinds[0]).toBe('clear');
    expect(kinds.at(-1)).toBe('rain');
    expect(css.startsWith('linear-gradient(to right, ')).toBe(true);
    expect(css).toContain(`${SCENE_COLOR.clear} 0.00% 10.00%`);
    expect(css).toContain(`${SCENE_COLOR.rain} 90.00% 100.00%`);
  });

  it('place la position sur le tracé', () => {
    const line: LngLat[] = [[7, 47], [7.1, 47]];
    const cum = cumulativeM(line);
    expect(positionAt(line, cum, 0)).toEqual([7, 47]);
    expect(positionAt(line, cum, 1)).toEqual([7.1, 47]);
    expect(positionAt(line, cum, 0.5)[0]).toBeCloseTo(7.05, 4);
    expect(positionAt(line, cum, 5)).toEqual([7.1, 47]);
  });
});
