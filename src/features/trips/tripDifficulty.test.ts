import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '@/features/analysis/types';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { planTrip } from './plan';
import { tripDifficulty } from './tripStats';
import type { Trip } from './types';

const KM = 1 / 111.195;

function stage(id: string, from: LngLat, km: number, extra: Partial<Route> = {}): Route {
  const to: LngLat = [from[0], from[1] + km * KM];
  return {
    id,
    name: `Étape ${id}`,
    activity: 'moto',
    points: [from, to],
    closed: false,
    legs: [{ coords: [from, to], split: { road: km * 600, track: km * 400, path: 0 } }],
    stats: { distanceM: km * 1000, ascentM: 100, descentM: 80, minEleM: 500, maxEleM: 900, durationS: 3600 },
    profile: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Route;
}

const trip = (stageIds: string[]): Trip => ({ id: 't', name: 'Voyage', stageIds, maxHoursPerDay: 6, createdAt: 0, updatedAt: 0 });
const event = (kind: TraceEvent['kind'], level: TraceEvent['level'], distanceM: number, lengthM: number): TraceEvent => ({ kind, level, distanceM, lengthM, lngLat: [7, 47], label: kind });

const calm = stage('a', [7, 47], 60);
const rough = stage('b', [7, 47 + 60 * KM], 30, { events: [event('steep', 3, 10_000, 1_500), event('barrier', 2, 20_000, 0), event('rough', 1, 29_500, 2_000)], rating: 'hard' });

describe('difficulté jour par jour', () => {
  it('place les passages difficiles sur l’axe du voyage, sans la réglementation', () => {
    const days = tripDifficulty(planTrip(trip(['a', 'b']), [calm, rough]));
    expect(days.map((d) => d.stage)).toEqual([1, 2]);
    expect(days[0]).toMatchObject({ startM: 0, endM: 60_000, rating: 'easy', spans: [] });
    expect(days[1]).toMatchObject({ startM: 60_000, endM: 90_000, rating: 'hard', activity: 'moto' });
    expect(days[1].spans).toEqual([
      { startM: 70_000, endM: 71_500, level: 3, kind: 'steep' },
      // Un passage qui dépasse la fin de l’étape est coupé à celle-ci.
      { startM: 89_500, endM: 90_000, level: 1, kind: 'rough' },
    ]);
  });

  it('saute une étape dont le parcours a disparu sans décaler les suivantes', () => {
    const days = tripDifficulty(planTrip(trip(['a', 'gone', 'b']), [calm, rough]));
    expect(days.map((d) => [d.stage, d.startM])).toEqual([
      [1, 0],
      [3, 60_000],
    ]);
  });

  it('ne donne rien pour un voyage sans étape', () => {
    expect(tripDifficulty(planTrip(trip([]), []))).toEqual([]);
  });
});
