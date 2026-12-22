import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import { haversineM, type LngLat } from '@/lib/geo';
import {
  derivePath,
  insertionIndexAt,
  legKey,
  legsFromRoute,
  pathMidpoints,
  pointAlong,
  routePath,
  routeSplit,
  routeSurface,
  terrainShare,
} from './path';
import type { LegEntry, RoutedLeg } from './types';

const A: LngLat = [7.1, 47.2];
const B: LngLat = [7.2, 47.2];
const C: LngLat = [7.2, 47.3];
const ENGINE = 'm:car:70';

const leg = (coords: LngLat[], split = { road: 100, track: 300, path: 0 }): RoutedLeg => ({
  coords,
  distanceM: 400,
  split,
  surface: [[0, 'road']],
});

describe('derivePath', () => {
  it('laisse en attente les tronçons non calculés, reliés provisoirement en ligne droite', () => {
    const path = derivePath({ points: [A, B, C], closed: false, engine: ENGINE, legs: {} });
    expect(path.segments.map((s) => s.state)).toEqual(['pending', 'pending']);
    expect(path.coords).toEqual([A, B, C]);
    expect(path.pending).toBe(2);
    expect(path.split).toBeNull();
  });

  it('ajoute le segment de retour quand la boucle est fermée', () => {
    const path = derivePath({ points: [A, B, C], closed: true, engine: ENGINE, legs: {} });
    expect(path.segments).toHaveLength(3);
    expect(path.coords.at(-1)).toEqual(A);
  });

  it('utilise les tronçons calculés et relie les points posés au tracé', () => {
    const mid: LngLat = [7.15, 47.201];
    const legs: Record<string, LegEntry> = {
      [legKey(A, B, ENGINE)]: leg([[7.1001, 47.2001], mid, [7.1999, 47.2001]]),
      [legKey(B, C, ENGINE)]: 'failed',
    };
    const path = derivePath({ points: [A, B, C], closed: false, engine: ENGINE, legs });
    expect(path.segments.map((s) => s.state)).toEqual(['routed', 'failed']);
    expect(path.segments[0].coords[0]).toEqual(A);
    expect(path.segments[0].coords.at(-1)).toEqual(B);
    expect(path.segments[0].coords).toContainEqual(mid);
    expect(path.segments[0].surface).toEqual([[0, 'road']]);
    expect(path.failed).toBe(1);
    expect(path.split).toEqual({ road: 100, track: 300, path: 0 });
  });

  it('ne duplique pas les extrémités déjà alignées', () => {
    const legs = { [legKey(A, B, ENGINE)]: leg([A, [7.15, 47.21], B]) };
    const path = derivePath({ points: [A, B], closed: false, engine: ENGINE, legs });
    expect(path.segments[0].coords).toHaveLength(3);
  });

  it('conserve les manœuvres en tenant compte du raccord au départ', () => {
    const shifted: LngLat = [7.1001, 47.2001];
    const maneuver = { lngLat: [7.15, 47.21] as LngLat, distanceM: 500, command: 8, exit: 0, angle: -5 };
    const legs = { [legKey(A, B, ENGINE)]: { ...leg([shifted, maneuver.lngLat, B]), maneuvers: [maneuver] } };
    const path = derivePath({ points: [A, B], closed: false, engine: ENGINE, legs });
    expect(path.segments[0].maneuvers?.[0].distanceM).toBeCloseTo(500 + haversineM(A, shifted), 5);
  });

  it('change de signature quand un tronçon est calculé ou que le profil change', () => {
    const base = { points: [A, B], closed: false, legs: {} };
    const pending = derivePath({ ...base, engine: ENGINE });
    const routed = derivePath({ ...base, engine: ENGINE, legs: { [legKey(A, B, ENGINE)]: leg([A, B]) } });
    const other = derivePath({ ...base, engine: 'm:car:20' });
    expect(new Set([pending.signature, routed.signature, other.signature]).size).toBe(3);
    expect(derivePath({ ...base, engine: ENGINE }).signature).toBe(pending.signature);
  });
});

describe('points milieux', () => {
  it('se posent sur le tracé calculé et non sur la corde', () => {
    const detour: LngLat[] = [A, [7.1, 47.3], [7.2, 47.3], B];
    const path = derivePath({ points: [A, B], closed: false, engine: ENGINE, legs: { [legKey(A, B, ENGINE)]: leg(detour) } });
    const [mid] = pathMidpoints(path.segments);
    expect(mid.index).toBe(1);
    expect(mid.lngLat[1]).toBeGreaterThan(47.25);
  });

  it('numérote l’insertion, boucle comprise', () => {
    const path = derivePath({ points: [A, B, C], closed: true, engine: ENGINE, legs: {} });
    expect(pathMidpoints(path.segments).map((m) => m.index)).toEqual([1, 2, 3]);
  });

  it('trouve le point à mi-longueur', () => {
    expect(pointAlong([A, B], 0.5)).toEqual([7.15, 47.2]);
    expect(pointAlong([A], 0.5)).toEqual(A);
  });
});

describe('parcours enregistrés', () => {
  const route: Route = {
    id: 'r',
    name: 'test',
    activity: '4x4',
    points: [A, B, C],
    closed: false,
    terrain: 70,
    legs: [
      { coords: [A, [7.15, 47.21], B], split: { road: 100, track: 300, path: 0 }, surface: [[0, 'road'], [100, 'track']] },
      { coords: [B, C], split: null },
    ],
    stats: { distanceM: 1, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
    profile: null,
    createdAt: 1,
    updatedAt: 1,
  };

  it('reconstruit seulement les tronçons calculés', () => {
    const legs = legsFromRoute(route);
    expect(Object.keys(legs)).toEqual([legKey(A, B, 'm:car:70')]);
    expect(legs[legKey(A, B, 'm:car:70')].surface).toEqual([[0, 'road'], [100, 'track']]);
    const path = derivePath({ points: route.points, closed: false, engine: 'm:car:70', legs });
    expect(path.segments.map((s) => s.state)).toEqual(['routed', 'pending']);
  });

  it('ne reconstruit rien pour un ancien parcours sans tronçons', () => {
    expect(legsFromRoute({ ...route, legs: undefined })).toEqual({});
  });

  it('donne le tracé complet, ou les points reliés à défaut', () => {
    expect(routePath(route)).toEqual([A, [7.15, 47.21], B, C]);
    expect(routePath({ ...route, legs: undefined })).toEqual([A, B, C]);
  });

  it('cumule la répartition et en déduit la part de terrain', () => {
    const split = routeSplit(route);
    expect(split).toEqual({ road: 100, track: 300, path: 0 });
    expect(terrainShare(split)).toBeCloseTo(0.75);
    expect(terrainShare(null)).toBeNull();
    expect(routeSplit({ ...route, legs: undefined })).toBeNull();
  });

  it('décale les types de voie de chaque tronçon selon sa position sur le tracé', () => {
    const runs = routeSurface({
      ...route,
      legs: [
        { coords: [A, B], split: null, surface: [[0, 'road'], [200, 'track']] },
        { coords: [B, C], split: null, surface: [[0, 'path']] },
      ],
    });
    expect(runs.map(([, kind]) => kind)).toEqual(['road', 'track', 'path']);
    expect(runs[2][0]).toBeGreaterThan(runs[1][0]);
    expect(runs[2][0]).toBeCloseTo(7555, -1);
  });
});

describe('insertionIndexAt', () => {
  const path = derivePath({
    points: [A, B, C],
    closed: false,
    engine: ENGINE,
    legs: { [legKey(A, B, ENGINE)]: leg([A, B]), [legKey(B, C, ENGINE)]: leg([B, C]) },
  });

  it("renvoie l'indice du tronçon le plus proche", () => {
    expect(insertionIndexAt(path.segments, [7.15, 47.2005])).toBe(1);
    expect(insertionIndexAt(path.segments, [7.2005, 47.25])).toBe(2);
  });

  it('renvoie -1 sans tracé', () => {
    expect(insertionIndexAt([], A)).toBe(-1);
  });

  it('vise le tronçon de retour sur une boucle', () => {
    const loop = derivePath({ points: [A, B, C], closed: true, engine: ENGINE, legs: {} });
    expect(insertionIndexAt(loop.segments, [7.15, 47.25])).toBe(3);
  });
});
