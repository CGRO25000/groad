import { describe, expect, it } from 'vitest';
import { AVOID_FACTOR } from '@/features/routing/avoid';
import { buildGraph, metersPerUnit, nearestNode, nodeWays, shortestPath, toGlobal, toLngLat, wayUsage, type RawWay } from './localRouter';

const [BX, BY] = toGlobal([7.1, 47.2]).map(Math.round);
const way = (pts: [number, number][], extra: Partial<RawWay> = {}): RawWay => ({
  pts: pts.map(([x, y]) => [BX + x, BY + y]),
  cls: 'track',
  ...extra,
});
const at = (x: number, y: number) => toLngLat(BX + x, BY + y);
const route = (ways: RawWay[], activity: Parameters<typeof buildGraph>[1], from: [number, number], to: [number, number], avoid?: Parameters<typeof buildGraph>[2]) => {
  const g = buildGraph(ways, activity, avoid);
  const a = nearestNode(g, at(...from), 500);
  const b = nearestNode(g, at(...to), 500);
  return a === null || b === null ? null : shortestPath(g, a, b);
};

describe('routeur local', () => {
  it('convertit les coordonnées globales dans les deux sens', () => {
    const [lng, lat] = toLngLat(...(toGlobal([7.1, 47.2]) as [number, number]));
    expect(lng).toBeCloseTo(7.1, 9);
    expect(lat).toBeCloseTo(47.2, 9);
    expect(metersPerUnit(BY)).toBeGreaterThan(0.3);
    expect(metersPerUnit(BY)).toBeLessThan(0.8);
  });

  it('relie une voie qui se termine sur une autre sans sommet commun', () => {
    // La voie horizontale n'a pas de sommet en x=500 : le chemin latéral s'y raccorde à 1 unité près.
    const main = way([[0, 0], [1000, 0]]);
    const side = way([[500, 1], [500, 600]]);
    const noded = nodeWays([main, side]);
    expect(noded[0].pts.some(([x, y]) => x === BX + 500 && y === BY + 1)).toBe(true);
    const found = route([main, side], '4x4', [0, 0], [500, 600]);
    expect(found).not.toBeNull();
    expect(found!.distanceM).toBeGreaterThan(300);
  });

  it('ne raccorde pas une voie éloignée', () => {
    const main = way([[0, 0], [1000, 0]]);
    const far = way([[500, 40], [500, 600]]);
    expect(route([main, far], '4x4', [0, 0], [500, 600])).toBeNull();
  });

  it('préfère une piste à une route plus courte pour un 4x4, et l’inverse pour la distance seule', () => {
    const direct = way([[0, 0], [1000, 0]], { cls: 'primary' });
    const detour = way([[0, 0], [500, 220], [1000, 0]], { cls: 'track' });
    const found = route([direct, detour], '4x4', [0, 0], [1000, 0])!;
    expect(found.surface[0][1]).toBe('track');
    const onlyDirect = route([direct], '4x4', [0, 0], [1000, 0])!;
    expect(onlyDirect.surface[0][1]).toBe('road');
    expect(found.distanceM).toBeGreaterThan(onlyDirect.distanceM);
  });

  it('respecte les accès fermés, les sens uniques et le type de véhicule', () => {
    const closed = way([[0, 0], [800, 0]], { access: 'no' });
    expect(route([closed], '4x4', [0, 0], [800, 0])).toBeNull();

    const oneway = way([[0, 0], [800, 0]], { cls: 'minor', oneway: 1 });
    expect(route([oneway], '4x4', [0, 0], [800, 0])).not.toBeNull();
    expect(route([oneway], '4x4', [800, 0], [0, 0])).toBeNull();
    // Un vélo peut remonter un sens unique, pas un moteur.
    expect(route([oneway], 'vtt', [800, 0], [0, 0])).not.toBeNull();

    const path = way([[0, 0], [800, 0]], { cls: 'path', subclass: 'path' });
    expect(route([path], '4x4', [0, 0], [800, 0])).toBeNull();
    expect(route([path], 'rando', [0, 0], [800, 0])).not.toBeNull();
    expect(route([path], 'vtt', [0, 0], [800, 0])).not.toBeNull();
    expect(route([{ ...path, bicycle: 'no' }], 'vtt', [0, 0], [800, 0])).toBeNull();
    expect(route([{ ...path, foot: 'no' }], 'rando', [0, 0], [800, 0])).toBeNull();
  });

  it('exclut les autoroutes pour un vélo ou un piéton et traite les marches', () => {
    expect(wayUsage({ pts: [], cls: 'motorway' }, 'vtt')).toBeNull();
    expect(wayUsage({ pts: [], cls: 'trunk' }, 'rando')).toBeNull();
    expect(wayUsage({ pts: [], cls: 'path', subclass: 'steps' }, 'vtt')).toBeNull();
    expect(wayUsage({ pts: [], cls: 'path', subclass: 'steps' }, 'rando')).not.toBeNull();
    expect(wayUsage({ pts: [], cls: 'service', surface: 'unpaved' }, '4x4')?.kind).toBe('track');
  });

  it('contourne autoroutes et péages quand on les évite, sans les interdire', () => {
    const motorway = way([[0, 0], [1000, 0]], { cls: 'motorway' });
    const toll = way([[0, 0], [1000, 0]], { cls: 'primary', toll: true });
    const express = way([[0, 0], [1000, 0]], { cls: 'trunk', expressway: true });
    const back = way([[0, 0], [500, 1500], [1000, 0]], { cls: 'tertiary' });
    const cost = (ways: RawWay[], avoid?: Parameters<typeof buildGraph>[2]) => route(ways, '4x4', [0, 0], [1000, 0], avoid)!;

    expect(cost([motorway, back]).distanceM).toBeLessThan(cost([motorway, back], { motorways: true }).distanceM);
    expect(cost([motorway, back], { tolls: true }).distanceM).toBeLessThan(cost([motorway, back], { motorways: true }).distanceM);
    expect(cost([toll, back]).distanceM).toBeLessThan(cost([toll, back], { tolls: true }).distanceM);
    expect(cost([toll, back], { motorways: true }).distanceM).toBe(cost([toll, back]).distanceM);
    expect(cost([express, back]).distanceM).toBeLessThan(cost([express, back], { motorways: true }).distanceM);
    // Aucune autre voie : le trajet reste possible.
    expect(route([motorway], '4x4', [0, 0], [1000, 0], { motorways: true, tolls: true })).not.toBeNull();
    // Le vélo n'est pas concerné.
    expect(wayUsage(toll, 'vtt', { tolls: true })?.factor).toBe(wayUsage(toll, 'vtt')?.factor);
  });

  it('majore le coût des voies évitées du facteur prévu', () => {
    const base = wayUsage({ pts: [], cls: 'primary' }, 'moto')!.factor;
    expect(wayUsage({ pts: [], cls: 'primary', toll: true }, 'moto', { tolls: true })!.factor).toBe(base * AVOID_FACTOR);
    expect(wayUsage({ pts: [], cls: 'primary', toll: true }, 'moto', { motorways: true })!.factor).toBe(base);
    expect(wayUsage({ pts: [], cls: 'motorway' }, 'moto', { motorways: true })!.factor).toBeGreaterThan(wayUsage({ pts: [], cls: 'motorway' }, 'moto')!.factor);
  });

  it('la moto en quête de virages préfère les petites routes aux grands axes, les autres véhicules non', () => {
    const primary = way([[0, 0], [1000, 0]], { cls: 'primary' });
    const winding = way([[0, 0], [500, 600], [1000, 0]], { cls: 'tertiary' });
    const cost = (activity: 'moto' | '4x4', avoid?: Parameters<typeof buildGraph>[2]) => route([primary, winding], activity, [0, 0], [1000, 0], avoid)!;
    expect(cost('moto').distanceM).toBeLessThan(cost('moto', { curvy: true }).distanceM);
    expect(cost('4x4').distanceM).toBe(cost('4x4', { curvy: true }).distanceM);
    expect(wayUsage({ pts: [], cls: 'tertiary' }, 'moto', { curvy: true })!.factor).toBeLessThan(wayUsage({ pts: [], cls: 'primary' }, 'moto', { curvy: true })!.factor);
    expect(wayUsage({ pts: [], cls: 'primary' }, '4x4', { curvy: true })!.factor).toBe(wayUsage({ pts: [], cls: 'primary' }, '4x4')!.factor);
  });

  it("enchaîne des voies de part et d'autre d'une limite de tuile", () => {
    const a = way([[0, 0], [4096, 0]], { cls: 'minor' });
    const b = way([[4096, 0], [8000, 300]], { cls: 'minor' });
    const found = route([a, b], 'moto', [0, 0], [8000, 300])!;
    expect(found).not.toBeNull();
    expect(found.coords.length).toBe(3);
    expect(found.surface).toEqual([[0, 'road']]);
  });

  it("n'accroche pas un point trop éloigné du réseau", () => {
    const g = buildGraph([way([[0, 0], [100, 0]])], '4x4');
    expect(nearestNode(g, at(0, 0), 50)).not.toBeNull();
    expect(nearestNode(g, at(0, 5000), 100)).toBeNull();
  });

  it('découpe les types de voie le long du chemin', () => {
    const found = route([way([[0, 0], [400, 0]], { cls: 'minor' }), way([[400, 0], [900, 0]], { cls: 'track' })], '4x4', [0, 0], [900, 0])!;
    expect(found.surface.map(([, kind]) => kind)).toEqual(['road', 'track']);
    expect(found.surface[1][0]).toBeCloseTo(400 * metersPerUnit(BY), 0);
  });
});
