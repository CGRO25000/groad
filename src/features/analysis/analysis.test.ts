import { describe, expect, it } from 'vitest';
import { destinationPoint, type LngLat } from '@/lib/geo';
import { absoluteEvents, groupEvents, mergeRuns, rate, steepEvents } from './events';
import { assessNode, assessWay, parseTagString } from './osmTags';
import { buildQuery, matchTrace, parseOverpass, type OsmNode, type OsmWay } from './overpass';
import type { TraceEvent } from './types';

const A: LngLat = [7.0, 47.0];
const along = (d: number, bearing = 0): LngLat => destinationPoint(A, bearing, d);
const labels = (tags: Record<string, string>, activity: Parameters<typeof assessWay>[1]) => assessWay(tags, activity).map((f) => `${f.kind}:${f.level}`);

describe('assessWay', () => {
  it('lit les tags renvoyés par BRouter', () => {
    expect(parseTagString('highway=track tracktype=grade4 surface=gravel')).toEqual({
      highway: 'track',
      tracktype: 'grade4',
      surface: 'gravel',
    });
  });

  it('signale un accès interdit, privé ou réservé selon le véhicule', () => {
    expect(labels({ highway: 'track', motor_vehicle: 'no' }, '4x4')).toEqual(['restriction:3']);
    expect(labels({ highway: 'track', access: 'private' }, 'moto')).toEqual(['restriction:3']);
    expect(labels({ highway: 'track', motor_vehicle: 'agricultural' }, 'moto')).toEqual(['restriction:2']);
    // Le tag le plus précis décide : motorcar=yes l'emporte sur access=no.
    expect(labels({ highway: 'track', access: 'no', motorcar: 'yes' }, '4x4')).toEqual([]);
    // Une interdiction aux véhicules à moteur ne concerne pas un marcheur ni un vététiste.
    expect(labels({ highway: 'track', motor_vehicle: 'no' }, 'rando')).toEqual([]);
    expect(labels({ highway: 'track', motor_vehicle: 'no' }, 'vtt')).toEqual([]);
    expect(labels({ highway: 'path', bicycle: 'no' }, 'vtt')).toEqual(['restriction:3']);
  });

  it('évalue l’état de la voie', () => {
    expect(labels({ highway: 'track', tracktype: 'grade5' }, '4x4')).toEqual(['rough:2']);
    expect(labels({ highway: 'track', tracktype: 'grade5' }, 'moto')).toEqual(['rough:3']);
    expect(labels({ highway: 'track', tracktype: 'grade3' }, '4x4')).toEqual([]);
    expect(labels({ highway: 'track', tracktype: 'grade3' }, 'moto')).toEqual(['rough:1']);
    expect(labels({ highway: 'track', tracktype: 'grade2' }, '4x4')).toEqual([]);
    expect(labels({ highway: 'track', smoothness: 'bad', tracktype: 'grade4' }, 'moto')).toEqual(['rough:2']);
    expect(labels({ highway: 'track', surface: 'sand' }, '4x4')).toEqual(['rough:1']);
    expect(labels({ highway: 'track', surface: 'sand' }, 'moto')).toEqual(['rough:2']);
  });

  it('tient compte des échelles de difficulté propres à la randonnée et au VTT', () => {
    expect(labels({ highway: 'path', sac_scale: 'demanding_mountain_hiking' }, 'rando')).toEqual(['rough:2']);
    expect(labels({ highway: 'path', sac_scale: 'demanding_mountain_hiking' }, '4x4')).toEqual(['narrow:2']);
    expect(labels({ highway: 'path', 'mtb:scale': '3' }, 'vtt')).toEqual(['rough:3']);
  });

  it('signale sentiers étroits et gabarits pour les gros véhicules, et les gués', () => {
    expect(labels({ highway: 'path' }, '4x4')).toEqual(['narrow:2']);
    expect(labels({ highway: 'path' }, 'moto')).toEqual([]);
    expect(labels({ highway: 'track', maxwidth: '2.2' }, '4x4')).toEqual(['limit:1']);
    expect(labels({ highway: 'track', ford: 'yes' }, 'moto')).toEqual(['ford:2']);
  });

  it('ne signale rien sur une route ordinaire', () => {
    expect(labels({ highway: 'residential', surface: 'asphalt' }, '4x4')).toEqual([]);
  });
});

describe('assessNode', () => {
  it('relève les barrières, plus gênantes pour un véhicule à moteur', () => {
    expect(assessNode({ barrier: 'gate' }, '4x4')[0]).toMatchObject({ kind: 'barrier', level: 2 });
    expect(assessNode({ barrier: 'stile' }, 'rando')[0]).toMatchObject({ kind: 'barrier', level: 1 });
    expect(assessNode({ barrier: 'fence' }, '4x4')).toEqual([]);
    expect(assessNode({ highway: 'crossing' }, '4x4')).toEqual([]);
  });
});

describe('événements', () => {
  const finding = { kind: 'rough' as const, level: 2 as const, label: 'Piste dégradée' };

  it('fusionne les passages voisins ayant le même constat', () => {
    const events = mergeRuns([
      { fromM: 100, toM: 200, at: along(150), findings: [finding] },
      { fromM: 210, toM: 300, at: along(250), findings: [finding] },
      { fromM: 900, toM: 950, at: along(925), findings: [finding] },
    ]);
    expect(events.map((e) => [e.distanceM, e.lengthM])).toEqual([
      [100, 200],
      [900, 50],
    ]);
  });

  it('détecte une pente soutenue et ignore le plat', () => {
    const dist = Array.from({ length: 41 }, (_, i) => i * 20);
    const coords = dist.map((d) => along(d));
    // 25 % entre 200 m et 400 m, plat ailleurs.
    const ele = dist.map((d) => 500 + Math.max(0, Math.min(d, 400) - 200) * 0.25);
    const steep = steepEvents(coords, dist, ele);
    expect(steep).toHaveLength(1);
    expect(steep[0]).toMatchObject({ kind: 'steep', level: 2 });
    expect(steep[0].distanceM).toBeGreaterThanOrEqual(100);
    expect(steep[0].distanceM).toBeLessThanOrEqual(220);
    expect(steep[0].label).toMatch(/^Montée jusqu'à 2\d % /);
    expect(steepEvents(coords, dist, dist.map(() => 500))).toEqual([]);
  });

  it('se montre plus exigeant pour la randonnée que pour un véhicule à moteur', () => {
    const dist = Array.from({ length: 41 }, (_, i) => i * 20);
    const coords = dist.map((d) => along(d));
    // 13 % : banal en 4x4, sensible à pied.
    const ele = dist.map((d) => 500 + d * 0.13);
    expect(steepEvents(coords, dist, ele, '4x4')).toEqual([]);
    expect(steepEvents(coords, dist, ele, 'rando')[0]).toMatchObject({ kind: 'steep', level: 1 });
  });

  it('note la difficulté sans compter la réglementation', () => {
    const event = (kind: TraceEvent['kind'], level: TraceEvent['level'], lengthM: number): TraceEvent => ({
      kind,
      level,
      lengthM,
      distanceM: 0,
      lngLat: A,
      label: kind,
    });
    expect(rate([])).toBe('easy');
    expect(rate([event('restriction', 3, 500), event('barrier', 2, 0)])).toBe('easy');
    expect(rate([event('rough', 2, 80)])).toBe('medium');
    expect(rate([event('rough', 1, 600)])).toBe('medium');
    expect(rate([event('steep', 3, 60)])).toBe('hard');
    expect(rate([event('rough', 2, 300), event('steep', 2, 300)])).toBe('hard');
    expect(rate([event('rough', 3, 250)])).toBe('extreme');
  });

  it('place les événements des tronçons le long du parcours entier', () => {
    const e: TraceEvent = { kind: 'rough', level: 2, distanceM: 100, lengthM: 50, lngLat: A, label: 'x' };
    const events = absoluteEvents([
      { coords: [A, along(1000)], split: { road: 1000, track: 0, path: 0 }, events: [] },
      // Le moteur annonce 400 m pour un tronçon de 800 m : les distances sont doublées.
      { coords: [along(1000), along(1800)], split: { road: 400, track: 0, path: 0 }, events: [e] },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0].distanceM).toBeCloseTo(1000 + 200, -1);
    expect(events[0].lengthM).toBeCloseTo(100, -1);
  });

  it('regroupe par nature', () => {
    const base = { distanceM: 0, lengthM: 0, lngLat: A };
    const groups = groupEvents([
      { ...base, kind: 'barrier', level: 2, label: 'Barrière : portail' },
      { ...base, kind: 'barrier', level: 2, label: 'Barrière : borne', distanceM: 10 },
      { ...base, kind: 'ford', level: 2, label: 'Gué' },
    ]);
    expect(groups.map((g) => [g.kind, g.count])).toEqual([
      ['barrier', 2],
      ['ford', 1],
    ]);
    expect(groups[0].label).toBe('Barrière : 2 passages');
    expect(groups[1].label).toBe('Gué');
  });
});

describe('rapprochement avec OpenStreetMap', () => {
  // Trace vers le nord sur 1 000 m : route goudronnée, puis piste avec accès interdit aux motorisés.
  const trace: LngLat[] = [0, 250, 500, 750, 1000].map((d) => along(d));
  const road: OsmWay = { id: 1, tags: { highway: 'tertiary', surface: 'asphalt' }, geometry: [along(0), along(500)] };
  const track: OsmWay = {
    id: 2,
    tags: { highway: 'track', tracktype: 'grade4', motor_vehicle: 'no' },
    geometry: [along(500), along(1000)],
  };

  it('répartit la distance par type de voie', () => {
    const { split, unknownM } = matchTrace(trace, [road, track], [], '4x4');
    expect(split.road).toBeGreaterThan(450);
    expect(split.road).toBeLessThan(550);
    expect(split.track).toBeGreaterThan(450);
    expect(split.track).toBeLessThan(550);
    expect(split.path).toBe(0);
    expect(unknownM).toBeLessThan(15);
  });

  it('relève accès interdit, piste dégradée et barrière aux bons endroits', () => {
    const barrier: OsmNode = { id: 3, tags: { barrier: 'gate' }, lngLat: along(700) };
    const { events } = matchTrace(trace, [road, track], [barrier], '4x4');
    const kinds = events.map((e) => e.kind).sort();
    expect(kinds).toEqual(['barrier', 'restriction', 'rough']);
    const restriction = events.find((e) => e.kind === 'restriction')!;
    expect(restriction.level).toBe(3);
    expect(restriction.distanceM).toBeGreaterThan(450);
    expect(restriction.lengthM).toBeGreaterThan(400);
    expect(events.find((e) => e.kind === 'barrier')!.distanceM).toBeCloseTo(700, -1);
    // Un marcheur n'est pas concerné par l'interdiction aux véhicules à moteur.
    expect(matchTrace(trace, [road, track], [], 'rando').events.map((e) => e.kind)).toEqual(['rough']);
  });

  it('compte comme inconnu ce qui est loin de toute voie, et ignore les trottoirs', () => {
    expect(matchTrace(trace, [], [], '4x4').unknownM).toBeCloseTo(1000, -1);
    const sidewalk: OsmWay = { id: 4, tags: { highway: 'footway', footway: 'sidewalk' }, geometry: [along(0), along(1000)] };
    const { split } = matchTrace(trace, [road, sidewalk], [], '4x4');
    expect(split.path).toBe(0);
  });

  it('construit la requête et lit la réponse Overpass', () => {
    const query = buildQuery([A, along(100)]);
    expect(query).toContain('way(around:30,47.00000,7.00000,');
    expect(query).toContain('["barrier"]');
    const parsed = parseOverpass({
      elements: [
        { type: 'way', id: 1, tags: { highway: 'track' }, geometry: [{ lat: 47, lon: 7 }, { lat: 47.001, lon: 7 }] },
        { type: 'node', id: 2, lat: 47.0005, lon: 7, tags: { barrier: 'gate' } },
        { type: 'relation', id: 3 },
      ],
    });
    expect(parsed.ways[0].geometry[1]).toEqual([7, 47.001]);
    expect(parsed.nodes[0].lngLat).toEqual([7, 47.0005]);
  });
});
