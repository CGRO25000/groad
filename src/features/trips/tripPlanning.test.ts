import { describe, expect, it } from 'vitest';
import type { Vehicle } from '@/features/garage/garageStore';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { breakSeconds, planTrip } from './plan';
import { summarizeTrip, tripProfile } from './tripStats';
import type { Trip } from './types';

const KM = 1 / 111.195;

function stage(id: string, from: LngLat, km: number, durationS: number, extra: Partial<Route> = {}): Route {
  const to: LngLat = [from[0], from[1] + km * KM];
  return {
    id,
    name: `Étape ${id}`,
    activity: 'moto',
    points: [from, to],
    closed: false,
    legs: [{ coords: [from, to], split: { road: km * 600, track: km * 400, path: 0 } }],
    stats: { distanceM: km * 1000, ascentM: 100, descentM: 80, minEleM: 500, maxEleM: 900, durationS },
    profile: { stepM: 1000, ele: Array.from({ length: Math.floor(km) + 1 }, (_, i) => 500 + i * 5) },
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Route;
}

const trip = (stageIds: string[], extra: Partial<Trip> = {}): Trip => ({ id: 't', name: 'Voyage', stageIds, maxHoursPerDay: 6, createdAt: 0, updatedAt: 0, ...extra });

const a = stage('a', [7, 47], 60, 3 * 3600);
const b = stage('b', [7, 47 + 60 * KM], 90, 4 * 3600);
const c = stage('c', [7, 47 + 150 * KM], 40, 2 * 3600);

const vehicle = { id: 'v', name: 'Enduro', activity: 'moto', make: '', model: '', icon: 'moto', color: '#000', tankL: 10, consumption: 5 } as Vehicle;

const track = (id: string, distanceM: number, movingS: number): Track =>
  ({ id, name: id, stats: { distanceM, durationS: movingS + 600, movingS, avgSpeedMs: distanceM / movingS, maxSpeedMs: 25, ascentM: 400, descentM: 380 } }) as unknown as Track;

describe('jours de repos', () => {
  it('décalent les dates des étapes suivantes sans changer leur numéro', () => {
    const plan = planTrip(trip(['a', 'b', 'c'], { startDate: '2026-07-10', stageInfo: { a: { restAfter: 2 } } }), [a, b, c]);
    expect(plan.stages.map((s) => s.day)).toEqual([1, 2, 3]);
    expect(plan.stages[0].date).toEqual(new Date(2026, 6, 10));
    expect(plan.stages[1].date).toEqual(new Date(2026, 6, 13));
    expect(plan.stages[2].date).toEqual(new Date(2026, 6, 14));
    expect(plan.calendarDays).toBe(5);
    expect(plan.restDays).toBe(2);
    expect(plan.endDate).toEqual(new Date(2026, 6, 14));
  });

  it('un repos après la dernière étape ne prolonge pas le voyage', () => {
    const plan = planTrip(trip(['a', 'b'], { startDate: '2026-07-10', stageInfo: { b: { restAfter: 3 } } }), [a, b]);
    expect(plan.calendarDays).toBe(2);
    expect(plan.restDays).toBe(0);
  });

  it('sans étape, aucun jour', () => {
    const plan = planTrip(trip([], { startDate: '2026-07-10' }), []);
    expect(plan.calendarDays).toBe(0);
    expect(plan.endDate).toBeNull();
  });
});

describe('horaires', () => {
  it('calcule départ et arrivée avec les pauses, selon l’heure du voyage puis celle de l’étape', () => {
    const t = trip(['a', 'b'], { startDate: '2026-07-10', startTime: '09:00', breakMin: 60, stageInfo: { b: { startTime: '07:30' } } });
    const plan = planTrip(t, [a, b]);
    expect(plan.stages[0].departure).toEqual(new Date(2026, 6, 10, 9, 0));
    expect(plan.stages[0].arrival).toEqual(new Date(2026, 6, 10, 13, 0));
    expect(plan.stages[1].departure).toEqual(new Date(2026, 6, 11, 7, 30));
    expect(plan.stages[1].arrival).toEqual(new Date(2026, 6, 11, 12, 30));
  });

  it('réduit les pauses sur une petite étape', () => {
    expect(breakSeconds(3 * 3600, 60)).toBe(3600);
    expect(breakSeconds(5 * 3600, 60)).toBe(3600);
    expect(breakSeconds(3600, 60)).toBe(1200);
    expect(breakSeconds(0, 90)).toBe(0);
  });

  it('sans date, aucun horaire', () => {
    const plan = planTrip(trip(['a']), [a]);
    expect(plan.stages[0].departure).toBeNull();
    expect(plan.stages[0].arrival).toBeNull();
    expect(plan.stages[0].sunset).toBeNull();
  });

  it('signale une arrivée après le coucher du soleil et un départ avant le lever', () => {
    const late = planTrip(trip(['a'], { startDate: '2026-12-20', startTime: '14:00' }), [stage('a', [7, 47], 60, 5 * 3600)]);
    expect(late.stages[0].warnings.some((w) => /soleil se couche/.test(w))).toBe(true);
    expect(late.stages[0].sunset).toBeInstanceOf(Date);
    const early = planTrip(trip(['a'], { startDate: '2026-12-20', startTime: '04:30' }), [a]);
    expect(early.stages[0].warnings.some((w) => /lever du soleil/.test(w))).toBe(true);
    const fine = planTrip(trip(['a'], { startDate: '2026-06-20', startTime: '08:30' }), [a]);
    expect(fine.stages[0].warnings).toEqual([]);
  });
});

describe('carburant', () => {
  it('estime la consommation et les ravitaillements avec le véhicule', () => {
    const plan = planTrip(trip(['b']), [b], { vehicle });
    // 90 km à 5 L/100 km ; 10 L = 200 km, 170 km utilisables : aucun plein en route.
    expect(plan.stages[0].fuelL).toBeCloseTo(4.5);
    expect(plan.stages[0].fuelStops).toBe(0);
    const long = planTrip(trip(['x']), [stage('x', [7, 47], 400, 8 * 3600)], { vehicle });
    expect(long.stages[0].fuelStops).toBe(2);
    expect(long.stages[0].warnings.some((w) => /Autonomie/.test(w))).toBe(true);
  });

  it('ne calcule rien sans véhicule renseigné ni pour un autre type de déplacement', () => {
    expect(planTrip(trip(['a']), [a]).stages[0].fuelL).toBeNull();
    expect(planTrip(trip(['a']), [stage('a', [7, 47], 60, 3600, { activity: 'rando' })], { vehicle }).stages[0].fuelL).toBeNull();
  });
});

describe('statistiques du voyage', () => {
  const t = trip(['a', 'b', 'c'], {
    fuelPrice: 2,
    riders: 2,
    currency: 'EUR',
    startDate: '2026-07-10',
    stageInfo: { a: { lodgingCost: 120, done: true, trackIds: ['t1'] }, b: { lodgingCost: 80, otherCost: 20 } },
  });
  const plan = planTrip(t, [a, b, c], { vehicle, tracks: [track('t1', 61_000, 3 * 3600)] });
  const summary = summarizeTrip(t, plan);

  it('totalise distance, durée, dénivelé et altitudes', () => {
    expect(summary.distanceM).toBeCloseTo(190_000, -2);
    expect(summary.durationS).toBe(9 * 3600);
    expect(summary.ascentM).toBe(300);
    expect(summary.descentM).toBe(240);
    expect(summary.minEleM).toBe(500);
    expect(summary.maxEleM).toBe(900);
    expect(summary.longest?.routeId).toBe('b');
    expect(summary.avgDistanceM).toBeCloseTo(63_333, -2);
  });

  it('répartit les types de voie et les difficultés', () => {
    expect(summary.split).not.toBeNull();
    expect(summary.terrainShare).toBeCloseTo(0.4, 1);
    expect(Object.values(summary.ratings).reduce((x, y) => x + y, 0)).toBe(3);
    expect(summary.hardest).not.toBeNull();
  });

  it('établit le budget avec carburant, hébergements, frais et part par personne', () => {
    // 190 km à 5 L/100 km = 9,5 L à 2 EUR.
    expect(summary.budget.fuelL).toBeCloseTo(9.5);
    expect(summary.budget.fuel).toBeCloseTo(19);
    expect(summary.budget.lodging).toBe(200);
    expect(summary.budget.other).toBe(20);
    expect(summary.budget.total).toBeCloseTo(239);
    expect(summary.budget.perRider).toBeCloseTo(119.5);
    expect(summary.budget.perDay).toBeCloseTo(79.67, 1);
    expect(summary.budget.currency).toBe('EUR');
  });

  it('suit l’avancement et compare le réel à l’estimé', () => {
    expect(summary.progress).toMatchObject({ done: 1, total: 3 });
    expect(summary.progress.ratio).toBeCloseTo(60 / 190, 2);
    expect(summary.actual).toMatchObject({ stages: 1, tracks: 1, distanceM: 61_000, movingS: 3 * 3600, ascentM: 400 });
    expect(summary.actual?.avgSpeedMs).toBeCloseTo(61_000 / (3 * 3600), 3);
    // Étape a : 3 h estimées, 3 h roulées.
    expect(summary.pace).toBeCloseTo(1);
  });

  it('sans prix ni véhicule, le carburant reste inconnu', () => {
    const bare = summarizeTrip(trip(['a']), planTrip(trip(['a']), [a]));
    expect(bare.budget.fuel).toBeNull();
    expect(bare.budget.fuelL).toBeNull();
    expect(bare.budget.total).toBe(0);
    expect(bare.budget.perRider).toBeNull();
    expect(bare.actual).toBeNull();
    expect(bare.pace).toBeNull();
  });

  it('assemble le profil d’altitude étape par étape', () => {
    const profile = tripProfile(plan)!;
    expect(profile.bounds.map((x) => x.stage)).toEqual([1, 2, 3]);
    expect(profile.totalM).toBeCloseTo(190_000, -2);
    expect(profile.samples[0].x).toBe(0);
    expect(profile.samples.at(-1)!.x).toBeLessThanOrEqual(profile.totalM);
    expect(profile.minEle).toBe(500);
    expect(tripProfile(planTrip(trip(['a']), [stage('a', [7, 47], 10, 3600, { profile: null })]))).toBeNull();
  });
});
