import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '@/features/analysis/types';
import type { RoutedLeg, SurfaceRun } from '@/features/routing/types';
import { haversineM, type LngLat } from '@/lib/geo';
import { absoluteEvents } from '@/features/analysis/events';
import {
  breakMinutesOf,
  buildTimeline,
  clockFromMinutes,
  connectLeg,
  distAt,
  isAutoStop,
  joinLegs,
  minutesOfClock,
  nextCut,
  planBreakTargets,
  sliceLeg,
  suggestStartTime,
  timeAt,
  totalBreakMin,
} from './autoPlan';

const KM = 1 / 111.195;
const east = (km: number): number => 7 + (km * KM) / Math.cos((47 * Math.PI) / 180);
const pt = (km: number): LngLat => [east(km), 47];

function leg(fromKm: number, toKm: number, surface: SurfaceRun[] = [[0, 'road']], events?: TraceEvent[]): RoutedLeg {
  const coords = Array.from({ length: 11 }, (_, i) => pt(fromKm + ((toKm - fromKm) * i) / 10));
  const distanceM = (toKm - fromKm) * 1000;
  const split = { road: 0, track: 0, path: 0 } as RoutedLeg['split'];
  surface.forEach(([start, kind], i) => {
    const end = i + 1 < surface.length ? surface[i + 1][0] : distanceM;
    split[kind] = (split[kind] ?? 0) + end - start;
  });
  return { coords, distanceM, split, surface, events };
}

// Tracé rectiligne de `km` kilomètres, repères tous les 10 km ; moto à 30 km/h par défaut.
const timeline = (km = 400, activity: 'moto' | '4x4' = 'moto') => buildTimeline(Array.from({ length: km / 10 + 1 }, (_, i) => i * 10_000), null, activity);
const LIMIT = 6 * 3600;

describe('tracé continu', () => {
  it('met les tronçons bout à bout et situe chaque lieu saisi', () => {
    const joined = joinLegs([pt(0), pt(50), pt(120)], [leg(0, 50), leg(50, 120)]);
    expect(joined.waypointM[0]).toBe(0);
    expect(joined.waypointM[1]).toBeCloseTo(50_000, -2);
    expect(joined.waypointM[2]).toBeCloseTo(120_000, -2);
    expect(joined.totalM).toBeCloseTo(120_000, -2);
    expect(joined.legs).toHaveLength(2);
    expect(joined.legs[1].startM).toBeCloseTo(50_000, -2);
  });

  it('relie le tracé aux lieux exacts quand le moteur les a décalés', () => {
    const shifted = leg(0, 50);
    shifted.coords[0] = [shifted.coords[0][0], 47.0003];
    const connected = connectLeg(pt(0), shifted, pt(50));
    expect(haversineM(connected.coords[0], pt(0))).toBeLessThan(1);
    expect(connected.coords.length).toBe(shifted.coords.length + 1);
  });

  it('décale les manœuvres quand le départ est raccordé au tracé', () => {
    const shifted = leg(0, 50);
    shifted.coords[0] = [shifted.coords[0][0], 47.0003];
    shifted.maneuvers = [{ lngLat: pt(10), distanceM: 10_000, command: 8, exit: 0, angle: -5 }];
    const connected = connectLeg(pt(0), shifted, pt(50));
    expect(connected.maneuvers?.[0].distanceM).toBeCloseTo(10_000 + haversineM(pt(0), shifted.coords[0]), 5);
  });
});

describe('morceau de tronçon', () => {
  const surface: SurfaceRun[] = [
    [0, 'road'],
    [20_000, 'track'],
  ];
  const events: TraceEvent[] = [
    { kind: 'rough', level: 2, distanceM: 25_000, lengthM: 500, lngLat: pt(25), label: 'Passage difficile' },
    { kind: 'barrier', level: 2, distanceM: 45_000, lengthM: 0, lngLat: pt(45), label: 'Barrière' },
  ];
  const source = leg(0, 50, surface, events);

  it('garde les types de voie et leurs distances', () => {
    const piece = sliceLeg(source, 10_000, 30_000);
    expect(piece.split.road).toBeCloseTo(10_000, -2);
    expect(piece.split.track).toBeCloseTo(10_000, -2);
    expect(piece.surface).toEqual([
      [0, 'road'],
      [expect.closeTo(10_000, -2), 'track'],
    ]);
    expect(haversineM(piece.coords[0], pt(10))).toBeLessThan(2);
    expect(haversineM(piece.coords.at(-1)!, pt(30))).toBeLessThan(2);
  });

  it('ne garde que les passages du morceau, à leur position relative', () => {
    const piece = sliceLeg(source, 10_000, 30_000);
    expect(piece.events).toHaveLength(1);
    const [absolute] = absoluteEvents([{ coords: piece.coords, split: piece.split, events: piece.events }]);
    expect(absolute.distanceM).toBeCloseTo(15_000, -2);
  });

  it('conserve les manœuvres du morceau avec leur distance relative', () => {
    const sourceWithManeuvers = { ...source, maneuvers: [
      { lngLat: pt(5), distanceM: 5_000, command: 2, exit: 0, angle: -90 },
      { lngLat: pt(25), distanceM: 25_000, command: 9, exit: 0, angle: 5 },
    ] };
    const piece = sliceLeg(sourceWithManeuvers, 10_000, 30_000);
    expect(piece.maneuvers).toHaveLength(1);
    expect(piece.maneuvers?.[0]).toMatchObject({ command: 9, distanceM: 15_000 });
  });

  it('découper puis recoller redonne la longueur du tronçon', () => {
    const a = sliceLeg(source, 0, 17_000);
    const b = sliceLeg(source, 17_000, 50_000);
    expect(a.distanceM + b.distanceM).toBeCloseTo(50_000, -2);
    expect((a.split.road ?? 0) + (b.split.road ?? 0)).toBeCloseTo(20_000, -2);
    expect((a.split.track ?? 0) + (b.split.track ?? 0)).toBeCloseTo(30_000, -2);
  });
});

describe('temps de conduite', () => {
  it('suit l’allure du véhicule et s’inverse', () => {
    const tl = timeline(400, 'moto');
    expect(timeAt(tl, 90_000)).toBeCloseTo(3 * 3600, 0);
    expect(distAt(tl, 3 * 3600)).toBeCloseTo(90_000, -1);
    const car = timeline(400, '4x4');
    expect(timeAt(car, 40_000)).toBeCloseTo(2 * 3600, 0);
  });

  it('compte la montée à vélo', () => {
    const dist = [0, 10_000, 20_000];
    const flat = buildTimeline(dist, [500, 500, 500], 'vtt');
    const climb = buildTimeline(dist, [500, 800, 1100], 'vtt');
    expect(timeAt(climb, 20_000)).toBeGreaterThan(timeAt(flat, 20_000));
  });
});

describe('journées', () => {
  const noNight = (n: number) => Array.from({ length: n }, () => false);

  it('ne coupe pas un trajet qui tient dans la journée', () => {
    const tl = timeline(150);
    expect(nextCut(tl, 0, [0, 100_000, 150_000], noNight(3), LIMIT)).toBeNull();
  });

  it('équilibre les journées : trois journées égales plutôt que 6 h + 6 h + 1 h', () => {
    const tl = timeline();
    const cut = nextCut(tl, 0, [0, 100_000, 400_000], noNight(3), LIMIT)!;
    expect(cut.waypoint).toBeNull();
    expect(cut.m).toBeCloseTo(133_333, -2);
    expect(cut.windowFromM).toBeCloseTo(90_000, -2);
    expect(cut.windowToM).toBeCloseTo(180_000, -2);
  });

  it('termine la journée à un lieu saisi proche de la coupure idéale', () => {
    const tl = timeline();
    const waypointM = [0, 120_000, 260_000, 400_000];
    const first = nextCut(tl, 0, waypointM, noNight(4), LIMIT)!;
    expect(first).toMatchObject({ waypoint: 1, m: 120_000 });
    const second = nextCut(tl, first.m, waypointM, noNight(4), LIMIT)!;
    expect(second).toMatchObject({ waypoint: 2, m: 260_000 });
    expect(nextCut(tl, second.m, waypointM, noNight(4), LIMIT)).toBeNull();
  });

  it('respecte une nuit imposée à un lieu', () => {
    const tl = timeline(300);
    const waypointM = [0, 100_000, 200_000, 300_000];
    const first = nextCut(tl, 0, waypointM, [false, true, false, false], LIMIT)!;
    expect(first).toMatchObject({ waypoint: 1, forced: true, m: 100_000 });
    const second = nextCut(tl, first.m, waypointM, [false, true, false, false], LIMIT)!;
    expect(second.m).toBeCloseTo(200_000, -2);
  });

  it('coupe toujours avant la conduite maximale, même sans lieu intermédiaire', () => {
    const tl = timeline();
    let from = 0;
    const days: number[] = [];
    for (let guard = 0; guard < 10; guard++) {
      const cut = nextCut(tl, from, [0, 400_000], noNight(2), LIMIT);
      if (!cut) break;
      days.push(cut.m - from);
      from = cut.m;
    }
    days.push(400_000 - from);
    expect(days).toHaveLength(3);
    for (const d of days) expect((d / 1000 / 30) * 3600).toBeLessThanOrEqual(LIMIT + 1);
  });
});

describe('pauses', () => {
  it('répartit les pauses d’une journée et place le repas au plus près de midi et demi', () => {
    const tl = timeline();
    // 150 km à 30 km/h : 5 h de route, départ à 8 h 30.
    const breaks = planBreakTargets(tl, 0, 150_000, 60, minutesOfClock('08:30'));
    expect(breaks.map((b) => b.kind)).toEqual(['rest', 'lunch']);
    expect(breaks[0].m).toBeCloseTo(60_000, -2);
    expect(breaks[1].m).toBeCloseTo(112_500, -2);
    expect(breaks.reduce((sum, b) => sum + b.minutes, 0)).toBe(60);
  });

  it('propose une seule pause sur une demi-journée', () => {
    const tl = timeline();
    const breaks = planBreakTargets(tl, 0, 90_000, 60, null);
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toMatchObject({ kind: 'lunch', minutes: 60 });
    expect(breaks[0].m).toBeCloseTo(45_000, -2);
  });

  it('n’en propose pas sur un court trajet ni si les pauses sont désactivées', () => {
    const tl = timeline();
    expect(planBreakTargets(tl, 0, 30_000, 60, null)).toEqual([]);
    expect(planBreakTargets(tl, 0, 150_000, 0, null)).toEqual([]);
  });

  it('réduit les pauses des petites journées comme le plan du voyage', () => {
    expect(totalBreakMin(3 * 3600, 60)).toBe(60);
    expect(totalBreakMin(1.5 * 3600, 60)).toBe(30);
  });
});

describe('départ conseillé', () => {
  const input = { from: pt(0), to: pt(150), driveS: 7 * 3600, breakS: 3600 };

  it('avance le départ quand on arriverait après le coucher du soleil', () => {
    const result = suggestStartTime({ ...input, date: new Date(2026, 11, 20), startTime: '09:00' });
    expect(result.time).not.toBeNull();
    expect(result.time! < '09:00').toBe(true);
  });

  it('ne change rien en été ni sans date', () => {
    expect(suggestStartTime({ ...input, driveS: 4 * 3600, date: new Date(2026, 5, 20), startTime: '08:30' }).time).toBeNull();
    expect(suggestStartTime({ ...input, date: null, startTime: '09:00' })).toEqual({ time: null, warning: null });
  });

  it('avertit quand même le lever du soleil ne suffit pas', () => {
    const result = suggestStartTime({ ...input, driveS: 12 * 3600, date: new Date(2026, 11, 20), startTime: '09:00' });
    expect(result.warning).toMatch(/de nuit/);
  });
});

describe('repères automatiques', () => {
  it('reconnaît les repères posés par le calcul et lit la durée de la pause', () => {
    expect(isAutoStop('brk-0-1')).toBe(true);
    expect(isAutoStop('stay-2')).toBe(true);
    expect(isAutoStop('abc')).toBe(false);
    expect(breakMinutesOf('Déjeuner ≈ 45 min · vers 12:10')).toBe(45);
    expect(breakMinutesOf('Nuit proposée')).toBe(0);
    expect(breakMinutesOf(undefined)).toBe(0);
  });

  it('convertit les horaires', () => {
    expect(minutesOfClock('08:30')).toBe(510);
    expect(clockFromMinutes(510)).toBe('08:30');
    expect(clockFromMinutes(1500)).toBe('01:00');
  });
});
