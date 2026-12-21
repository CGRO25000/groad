import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { planTrip } from './plan';
import type { Trip } from './types';

const KM = 1 / 111.195;

function stage(id: string, from: LngLat, km: number, durationS: number, extra: Partial<Route> = {}): Route {
  const to: LngLat = [from[0], from[1] + km * KM];
  return {
    id,
    name: `Étape ${id}`,
    activity: '4x4',
    points: [from, to],
    closed: false,
    legs: [{ coords: [from, to], split: null }],
    stats: { distanceM: km * 1000, ascentM: 100, descentM: 50, minEleM: null, maxEleM: null, durationS },
    profile: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Route;
}

const trip = (stageIds: string[], extra: Partial<Trip> = {}): Trip => ({
  id: 't',
  name: 'Voyage',
  stageIds,
  maxHoursPerDay: 6,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});

describe('planTrip', () => {
  const a = stage('a', [7, 47], 50, 4 * 3600);
  const b = stage('b', [7, 47 + 50 * KM], 80, 8 * 3600, { pois: [{ id: 'h', kind: 'lodging', name: 'Hôtel', lngLat: [7, 48] }] });
  const c = stage('c', [8, 47], 30, 2 * 3600);

  it('totalise distance, durée, dénivelé et jours', () => {
    const plan = planTrip(trip(['a', 'b']), [a, b]);
    expect(plan.days).toBe(2);
    expect(plan.distanceM).toBeCloseTo(130_000, -2);
    expect(plan.durationS).toBe(12 * 3600);
    expect(plan.ascentM).toBe(200);
    expect(plan.stages.map((s) => s.day)).toEqual([1, 2]);
  });

  it('signale une étape trop longue pour la durée visée', () => {
    const plan = planTrip(trip(['a', 'b']), [a, b]);
    expect(plan.stages[0].warnings).toEqual([]);
    expect(plan.stages[1].warnings[0]).toMatch(/Étape longue/);
    expect(planTrip(trip(['a', 'b'], { maxHoursPerDay: 8 }), [a, b]).stages[1].warnings).toEqual([]);
  });

  it('signale des étapes qui ne se suivent pas', () => {
    const plan = planTrip(trip(['a', 'c']), [a, c]);
    expect(plan.stages[1].warnings.some((w) => /transfert/.test(w))).toBe(true);
    expect(planTrip(trip(['a', 'b'], { maxHoursPerDay: 8 }), [a, b]).stages[1].warnings).toEqual([]);
  });

  it('compte les hébergements notés', () => {
    const plan = planTrip(trip(['a', 'b']), [a, b]);
    expect(plan.stages.map((s) => s.lodgings)).toEqual([0, 1]);
  });

  it('date chaque jour à partir du premier', () => {
    const plan = planTrip(trip(['a', 'b'], { startDate: '2026-12-30' }), [a, b]);
    expect(plan.stages[0].date?.getDate()).toBe(30);
    expect(plan.stages[1].date).toEqual(new Date(2026, 11, 31));
    expect(planTrip(trip(['a', 'b']), [a, b]).stages[0].date).toBeNull();
  });

  it('gère un parcours supprimé', () => {
    const plan = planTrip(trip(['a', 'zzz']), [a]);
    expect(plan.stages[1].route).toBeNull();
    expect(plan.stages[1].warnings[0]).toMatch(/supprimé/);
    expect(plan.distanceM).toBeCloseTo(50_000, -2);
  });
});
