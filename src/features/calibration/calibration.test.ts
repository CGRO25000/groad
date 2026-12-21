import { describe, expect, it } from 'vitest';
import type { Track } from '@/features/recording/types';
import { applyShift, durationFactor, durationSamples, shiftFor, type Feedback } from './calibration';

const fb = (id: string, delta: Feedback['delta'], activity: Feedback['activity'] = '4x4', shift = 0, at = 1): Feedback => ({ id, activity, at, delta, shift });

describe('difficulté calibrée', () => {
  it('ne change rien avec moins de trois retours', () => {
    expect(shiftFor([fb('a', -1), fb('b', -1)], '4x4')).toEqual({ shift: 0, count: 2 });
  });

  it('allège quand la plupart des sorties étaient plus faciles', () => {
    expect(shiftFor([fb('a', -1), fb('b', -1), fb('c', 0)], '4x4').shift).toBe(-1);
  });

  it('durcit quand la plupart des sorties étaient plus dures', () => {
    expect(shiftFor([fb('a', 1), fb('b', 1), fb('c', 1), fb('d', 0)], '4x4').shift).toBe(1);
  });

  it('reste neutre quand les avis se compensent', () => {
    expect(shiftFor([fb('a', 1), fb('b', -1), fb('c', 0), fb('d', 0)], '4x4').shift).toBe(0);
  });

  it("tient compte du décalage déjà affiché pour ne pas s'emballer", () => {
    // Estimation déjà allégée d'un niveau, puis jugée encore trop sévère : l'écart brut est de 2 niveaux.
    const all = [fb('a', -1, '4x4', -1), fb('b', -1, '4x4', -1), fb('c', -1, '4x4', -1)];
    expect(shiftFor(all, '4x4').shift).toBe(-2);
    // Estimation allégée et jugée juste : le décalage est confirmé, pas aggravé.
    expect(shiftFor([fb('a', 0, '4x4', -1), fb('b', 0, '4x4', -1), fb('c', 0, '4x4', -1)], '4x4').shift).toBe(-1);
  });

  it('ne mélange pas les véhicules et ne retient que les retours récents', () => {
    expect(shiftFor([fb('a', -1, 'moto'), fb('b', -1, 'moto'), fb('c', -1, 'moto')], '4x4')).toEqual({ shift: 0, count: 0 });
    const old = Array.from({ length: 12 }, (_, i) => fb(`o${i}`, -1, '4x4', 0, i));
    const recent = Array.from({ length: 12 }, (_, i) => fb(`r${i}`, 1, '4x4', 0, 1000 + i));
    expect(shiftFor([...old, ...recent], '4x4').shift).toBe(1);
  });

  it('borne les niveaux de difficulté', () => {
    expect(applyShift('extreme', -1)).toBe('hard');
    expect(applyShift('hard', -2)).toBe('easy');
    expect(applyShift('easy', -1)).toBe('easy');
    expect(applyShift('hard', 2)).toBe('extreme');
    expect(applyShift('medium', 0)).toBe('medium');
  });
});

const track = (id: string, activity: Track['activity'], distanceM: number, movingS: number, ascentM: number | null = null): Track => ({
  id,
  name: id,
  activity,
  points: [],
  breaks: [],
  stats: { distanceM, durationS: movingS, movingS, avgSpeedMs: null, maxSpeedMs: 0, ascentM, descentM: null },
  startedAt: 0,
  createdAt: 0,
  updatedAt: 0,
});

describe('durées calibrées sur les traces', () => {
  it('compare le temps passé en mouvement à l’estimation', () => {
    // 4x4 estimé à 25 km/h (voir ACTIVITY_INFO) : 50 km en 3 h au lieu de 2 h.
    const samples = durationSamples([track('a', '4x4', 50_000, 3 * 3600), track('b', 'moto', 50_000, 3600)], '4x4');
    expect(samples).toHaveLength(1);
    expect(samples[0].actualS / samples[0].predictedS).toBeGreaterThan(1);
  });

  it('ignore les traces trop courtes', () => {
    expect(durationSamples([track('a', '4x4', 1000, 3600), track('b', '4x4', 20_000, 100)], '4x4')).toEqual([]);
  });

  it('prend la médiane, borne le facteur et ignore les écarts négligeables', () => {
    const s = (ratio: number) => ({ predictedS: 1000, actualS: 1000 * ratio });
    expect(durationFactor([s(1.5), s(1.4), s(1.6)])).toEqual({ factor: 1.5, count: 3 });
    expect(durationFactor([s(3), s(3), s(3)]).factor).toBe(1.8);
    expect(durationFactor([s(0.1), s(0.2), s(0.3)]).factor).toBe(0.5);
    expect(durationFactor([s(1.03), s(0.97), s(1.01)]).factor).toBe(1);
    expect(durationFactor([s(2), s(2)])).toEqual({ factor: 1, count: 2 });
    // Une sortie exceptionnelle ne fausse pas la médiane.
    expect(durationFactor([s(1.2), s(1.25), s(5)]).factor).toBe(1.25);
  });
});
