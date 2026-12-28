import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '@/features/analysis/types';
import type { LngLat } from '@/lib/geo';
import { attentionAhead, attentionFor } from './attention';
import { buildInstructions } from './instructions';
import { cumulative, pathBearing, pointAt, snapToPath } from './path';
import { detourIsPoor, fartherRejoin, REJOIN_AHEAD_M, rejoinAheadM, rejoinPoint, remainingVia, spliceDetour } from './reroute';
import type { NavPath } from './types';

const KM = 1 / 111.195;

// Ligne droite vers le nord de 3 km, avec deux étapes et deux types de voie.
function northPath(): NavPath {
  const coords: LngLat[] = Array.from({ length: 31 }, (_, i) => [7, 47 + (i * 100) / 1000 * KM]);
  const cum = cumulative(coords);
  return {
    coords,
    cum,
    totalM: cum.at(-1)!,
    surface: [
      [0, 'road'],
      [1500, 'track'],
    ],
    stops: [1000, 2000],
  };
}

const event = (partial: Partial<TraceEvent> & Pick<TraceEvent, 'kind' | 'lngLat'>): TraceEvent => ({
  level: 2,
  distanceM: 0,
  lengthM: 0,
  label: 'Passage',
  ...partial,
});

describe('pathBearing', () => {
  it('donne le cap du tracé à une distance, même tout près de l’arrivée', () => {
    const path = northPath();
    expect(pathBearing(path, 500)).toBeCloseTo(0, 1);
    expect(pathBearing(path, path.totalM)).toBeCloseTo(0, 1);
    expect(pathBearing(path, -20)).toBeCloseTo(0, 1);
  });
});

describe('rejoinPoint', () => {
  it('rejoint un peu plus loin que le point le plus proche', () => {
    const path = northPath();
    const rejoin = rejoinPoint(path, 500);
    expect(rejoin.distanceM).toBeCloseTo(500 + REJOIN_AHEAD_M, 6);
  });

  it("ne dépasse pas l'arrivée", () => {
    const path = northPath();
    const rejoin = rejoinPoint(path, path.totalM - 50);
    expect(rejoin.distanceM).toBeCloseTo(path.totalM, 6);
    expect(rejoin.lngLat).toEqual(path.coords.at(-1));
  });

  it('rejoint plus loin quand on est loin du parcours', () => {
    const path = northPath();
    expect(rejoinPoint(path, 500, 400).distanceM).toBeCloseTo(500 + 600, 6);
    expect(rejoinPoint(path, 500, 30).distanceM).toBeCloseTo(500 + REJOIN_AHEAD_M, 6);
  });
});

describe('choix de la jonction', () => {
  it('recule de 300 m à 2 km selon l’écart au parcours', () => {
    expect(rejoinAheadM(0)).toBe(300);
    expect(rejoinAheadM(150)).toBe(300);
    expect(rejoinAheadM(600)).toBe(900);
    expect(rejoinAheadM(10_000)).toBe(2000);
  });

  it('juge suspect un détour sans commune mesure avec la distance à vol d’oiseau', () => {
    expect(detourIsPoor(400, 300)).toBe(false);
    expect(detourIsPoor(1300, 300)).toBe(false);
    expect(detourIsPoor(2500, 300)).toBe(true);
  });

  it('propose une jonction plus lointaine, bornée par l’arrivée', () => {
    const path = northPath();
    const near = rejoinPoint(path, 500);
    const far = fartherRejoin(path, near);
    expect(far.distanceM).toBeCloseTo(near.distanceM + 1500, 6);
    expect(fartherRejoin(path, rejoinPoint(path, path.totalM - 10)).distanceM).toBeCloseTo(path.totalM, 6);
  });

  it('compare les trajets par la distance qu’il restera à parcourir', () => {
    const path = northPath();
    const near = rejoinPoint(path, 500);
    const far = fartherRejoin(path, near);
    expect(remainingVia(1000, path, far)).toBeLessThan(remainingVia(1000, path, near));
    expect(remainingVia(500, path, near)).toBeCloseTo(500 + path.totalM - near.distanceM, 6);
  });
});

describe('spliceDetour', () => {
  const path = northPath();
  const rejoin = rejoinPoint(path, 1000);
  const origin: LngLat = [7.01, 47 + 1 * KM];
  const detour = { coords: [origin, rejoin.lngLat], surface: [[0, 'path']] as [number, 'path'][] };
  const next = spliceDetour(path, detour, rejoin);

  it('commence par le retour et finit sur le parcours initial', () => {
    expect(next.coords[0]).toEqual(origin);
    expect(next.coords.at(-1)).toEqual(path.coords.at(-1));
    expect(next.cum).toHaveLength(next.coords.length);
  });

  it('additionne le retour et la suite du parcours', () => {
    const detourM = next.cum[1];
    expect(next.totalM).toBeCloseTo(detourM + (path.totalM - rejoin.distanceM), 0);
  });

  it('reprend les types de voie et décale les suivants', () => {
    const detourM = next.cum[1];
    expect(next.surface[0]).toEqual([0, 'path']);
    expect(next.surface[1][1]).toBe('road');
    expect(next.surface[1][0]).toBeCloseTo(detourM, 6);
    const track = next.surface.find(([, kind]) => kind === 'track')!;
    expect(track[0]).toBeCloseTo(detourM + (1500 - rejoin.distanceM), 3);
  });

  it('ne garde que les étapes situées après la jonction', () => {
    const detourM = next.cum[1];
    expect(next.stops).toHaveLength(1);
    expect(next.stops[0]).toBeCloseTo(detourM + (2000 - rejoin.distanceM), 3);
  });

  it('donne un parcours dont les indications se calculent', () => {
    const instructions = buildInstructions(next);
    expect(instructions[0].kind).toBe('start');
    expect(instructions.at(-1)?.kind).toBe('end');
  });

  it('conserve les manœuvres du détour et de la partie restante', () => {
    const original: NavPath = {
      ...path,
      maneuvers: [
        { lngLat: pointAt(path, 500), distanceM: 500, command: 2, exit: 0, angle: -90 },
        { lngLat: pointAt(path, 2000), distanceM: 2000, command: 9, exit: 0, angle: 5 },
      ],
      fallbackRanges: [[1200, 1500]],
    };
    const diversion = { ...detour, maneuvers: [{ lngLat: origin, distanceM: 10, command: 5, exit: 0, angle: 90 }] };
    const result = spliceDetour(original, diversion, rejoin);
    expect(result.maneuvers?.map((maneuver) => maneuver.command)).toEqual([5, 9]);
    expect(result.maneuvers?.[1].distanceM).toBeCloseTo((result.cum[1] ?? 0) + 2000 - rejoin.distanceM, 3);
    expect(result.fallbackRanges?.[0][0]).toBeCloseTo(result.cum[1] ?? 0, 3);
  });

  it('place la position de départ sur le nouveau tracé', () => {
    expect(snapToPath(next, origin, null).offRouteM).toBeLessThan(1);
  });

  it("ajoute l'étape d'un détour, nommée, avant les étapes conservées", () => {
    const via = spliceDetour(path, { ...detour, stop: { distanceM: 40, name: 'Station Avia' } }, rejoin);
    expect(via.stops).toHaveLength(2);
    expect(via.stops[0]).toBe(40);
    expect(via.stopNames).toEqual(['Station Avia', null]);
    const instructions = buildInstructions(via);
    expect(instructions.find((i) => i.kind === 'via')?.text).toBe('Station Avia');
  });
});

describe('attention', () => {
  const path = northPath();
  const at = (m: number): LngLat => [7, 47 + (m / 1000) * KM];
  const steep = event({ kind: 'steep', level: 2, lngLat: at(800), label: 'Pente 18 %' });
  const mild = event({ kind: 'steep', level: 1, lngLat: at(900), label: 'Pente 11 %' });
  const barrier = event({ kind: 'barrier', level: 1, lngLat: at(2000), label: 'Barrière' });
  const far = event({ kind: 'ford', level: 3, lngLat: [7.5, 47.5], label: 'Gué' });

  const list = attentionFor([barrier, steep, mild, far], path);

  it('garde les difficultés sérieuses et la réglementation, triées sur le tracé', () => {
    expect(list.map((a) => a.event.label)).toEqual(['Pente 18 %', 'Barrière']);
    expect(list[0].distanceM).toBeCloseTo(800, 0);
    expect(list[1].distanceM).toBeCloseTo(2000, 0);
  });

  it('écarte les passages éloignés du tracé suivi', () => {
    expect(list.some((a) => a.event.kind === 'ford')).toBe(false);
  });

  it('ne retient que ce qui est devant, dans la limite donnée', () => {
    expect(attentionAhead(list, 700, 300).map((a) => a.event.label)).toEqual(['Pente 18 %']);
    expect(attentionAhead(list, 700, 3000)).toHaveLength(2);
    expect(attentionAhead(list, 1500, 3000).map((a) => a.event.label)).toEqual(['Barrière']);
  });
});
