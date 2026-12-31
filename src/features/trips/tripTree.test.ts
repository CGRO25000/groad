import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { insertionIndex, joinLines, placeWaypoints, waypointsByDay } from './tripTree';
import type { TripWaypoint } from './types';

// Deux journées d'environ 10 km vers l'est, à la latitude 47 (0,1318° de longitude ≈ 10 km).
const LAT = 47;
const STEP = 0.1318;
const run = (fromLng: number, toLng: number, steps = 50): LngLat[] => Array.from({ length: steps + 1 }, (_, i) => [fromLng + ((toLng - fromLng) * i) / steps, LAT] as LngLat);
const day1 = run(7, 7 + STEP);
const day2 = run(7 + STEP, 7 + 2 * STEP);
const lines = [day1, day2];

const wp = (id: string, lng: number, extra: Partial<TripWaypoint> = {}): TripWaypoint => ({ id, name: id, lngLat: [lng, LAT + 0.0001], ...extra });
const waypoints = [wp('depart', 7), wp('a', 7 + STEP * 0.5), wp('nuit', 7 + STEP, { overnight: true }), wp('c', 7 + STEP * 1.5, { poi: 'view' }), wp('arrivee', 7 + 2 * STEP)];

describe('joinLines', () => {
  it('donne la distance cumulée à la fin de chaque journée', () => {
    const { ends } = joinLines(lines);
    expect(ends[0]).toBeGreaterThan(9800);
    expect(ends[0]).toBeLessThan(10_200);
    expect(ends[1]).toBeGreaterThan(19_600);
  });
});

describe('placeWaypoints', () => {
  it('range chaque lieu dans la journée qui le contient, la nuit imposée à la fin de la sienne', () => {
    const placed = placeWaypoints(lines, waypoints);
    expect(placed.map((p) => p.day)).toEqual([0, 0, 0, 1, 1]);
    expect(placed[1].alongM).toBeGreaterThan(4800);
    expect(placed[1].alongM).toBeLessThan(5200);
    expect(placed[3].alongM).toBeGreaterThan(14_800);
  });

  it('suit l’ordre de la liste même quand le tracé revient sur ses pas', () => {
    const out = run(7, 7.1);
    const back = run(7.1, 7);
    const trip = [wp('d', 7), wp('loin', 7.1), wp('retour', 7.05), wp('f', 7)];
    const placed = placeWaypoints([out, back], trip);
    expect(placed[2].day).toBe(1);
    expect(placed[2].alongM).toBeGreaterThan(placed[1].alongM);
  });
});

describe('waypointsByDay', () => {
  it('liste les lieux intermédiaires de chaque journée', () => {
    expect(waypointsByDay(lines, waypoints)).toEqual([[1, 2], [3]]);
  });

  it('ne donne rien sans lieu intermédiaire', () => {
    expect(waypointsByDay(lines, waypoints.slice(0, 2))).toEqual([[], []]);
  });
});

describe('insertionIndex', () => {
  it('place un lieu après ceux qui le précèdent sur le trajet', () => {
    expect(insertionIndex(lines, waypoints, [7 + STEP * 0.75, LAT], 0)).toBe(2);
    expect(insertionIndex(lines, waypoints, [7 + STEP * 0.2, LAT], 0)).toBe(1);
  });

  it('ne dépasse jamais l’arrivée ni ne précède le départ', () => {
    expect(insertionIndex(lines, waypoints, [7 + STEP * 1.9, LAT], 1)).toBe(4);
    expect(insertionIndex(lines, waypoints, [7 + STEP * 1.2, LAT], 1)).toBe(3);
  });

  it('s’ajoute à la suite tant que le voyage n’a pas deux lieux', () => {
    expect(insertionIndex(lines, [], [7, LAT], 0)).toBe(0);
    expect(insertionIndex(lines, waypoints.slice(0, 1), [7, LAT], 0)).toBe(1);
  });
});
