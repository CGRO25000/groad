import { describe, expect, it } from 'vitest';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import { cumulativeM } from '@/lib/geo';
import { buildInstructions } from '@/features/navigation/instructions';
import { buildRoutePath } from '@/features/navigation/path';
import { escapeXml, fileSlug, routeToGpx, trackToGpx } from './gpx';
import { ImportError, parseGroadFile, toGroadFile } from './groadFile';

const route: Route = {
  id: 'r1',
  name: 'Col & <Sentier> "test"',
  activity: '4x4',
  points: [
    [7.18, 47.19],
    [7.2, 47.22],
  ],
  closed: false,
  terrain: 70,
  difficulty: 'hard',
  legs: [
    {
      coords: [
        [7.18, 47.19],
        [7.19, 47.205],
        [7.2, 47.22],
      ],
      split: { road: 1000, track: 500, path: 0 },
      surface: [
        [0, 'road'],
        [1000, 'track'],
      ],
    },
  ],
  events: [{ kind: 'steep', level: 2, distanceM: 400, lengthM: 100, lngLat: [7.19, 47.205], label: 'Pente 18 %' }],
  rating: 'hard',
  identity: { color: '#ef4444', symbol: 'star', glyph: '🚙' },
  pois: [{ id: 'p1', kind: 'fuel', name: 'Station <Avia>', lngLat: [7.19, 47.2], near: 'à 80 m du tracé' }],
  stats: { distanceM: 3600, ascentM: 100, descentM: 20, minEleM: 600, maxEleM: 700, durationS: 700 },
  profile: { stepM: 1000, ele: [600, 650, 700, 690] },
  createdAt: 1,
  updatedAt: 2,
};

const track: Track = {
  id: 't1',
  name: 'Balade',
  activity: 'moto',
  points: [
    [7.1, 47.1, 500, 1_700_000_000_000],
    [7.101, 47.101, 505, 1_700_000_005_000],
    [7.2, 47.2, null, 1_700_000_100_000],
    [7.201, 47.201, null, 1_700_000_105_000],
  ],
  breaks: [2],
  stats: { distanceM: 0, durationS: 0, movingS: 0, avgSpeedMs: null, maxSpeedMs: 0, ascentM: null, descentM: null },
  startedAt: 1_700_000_000_000,
  createdAt: 3,
  updatedAt: 3,
};

describe('GPX', () => {
  it('échappe les caractères réservés', () => {
    expect(escapeXml(`a<b>&"'`)).toBe('a&lt;b&gt;&amp;&quot;&apos;');
    expect(escapeXml('a\u0000b')).toBe('ab');
  });

  it('exporte le parcours avec son tracé, ses altitudes et ses points', () => {
    const gpx = routeToGpx(route);
    expect(gpx.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(gpx).toContain('<name>Col &amp; &lt;Sentier&gt; &quot;test&quot;</name>');
    expect(gpx).toContain('<wpt lat="47.190000" lon="7.180000"><name>Départ</name></wpt>');
    expect(gpx).toContain('<name>Station &lt;Avia&gt;</name>');
    expect((gpx.match(/<trkpt /g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(gpx).toContain('<ele>600.0</ele>');
    expect(gpx).not.toMatch(/<name>[^<]*<Sentier>/);
  });

  it('exporte une trace avec des segments et des heures', () => {
    const gpx = trackToGpx(track);
    expect((gpx.match(/<trkseg>/g) ?? []).length).toBe(2);
    expect(gpx).toContain('<time>2023-11-14T22:13:20.000Z</time>');
    expect(gpx).toContain('<ele>505.0</ele>');
  });

  it('propose un nom de fichier sûr', () => {
    expect(fileSlug('Sonceboz – Tavannes (été)')).toBe('sonceboz-tavannes-ete');
    expect(fileSlug('???')).toBe('parcours');
  });
});

let counter = 0;
const newId = () => `new-${++counter}`;

describe('fichier Groad', () => {
  it('conserve les manœuvres cohérentes et rejette celles qui ne sont pas sur le tracé', () => {
    const coords = route.legs![0].coords;
    const turn = { lngLat: coords[1], distanceM: cumulativeM(coords)[1], command: 8, exit: 0, angle: -5 };
    const withTurn: Route = { ...route, legs: [{ ...route.legs![0], maneuvers: [turn] }] };
    const parsed = parseGroadFile(toGroadFile({ kind: 'route', route: withTurn }), newId);
    if (parsed.kind !== 'route') throw new Error('route attendue');
    expect(parsed.route.legs?.[0].maneuvers).toEqual([turn]);
    expect(buildInstructions(buildRoutePath(parsed.route)).some((instruction) => instruction.text === 'Restez à gauche')).toBe(true);

    const invalid: Route = { ...route, legs: [{ ...route.legs![0], maneuvers: [{ ...turn, lngLat: [0, 0] }] }] };
    const rejected = parseGroadFile(toGroadFile({ kind: 'route', route: invalid }), newId);
    if (rejected.kind !== 'route') throw new Error('route attendue');
    expect(rejected.route.legs?.[0].maneuvers).toBeUndefined();
  });
  it('relit un parcours exporté, avec un nouvel identifiant', () => {
    const shared = parseGroadFile(toGroadFile({ kind: 'route', route }), newId, 10);
    expect(shared.kind).toBe('route');
    if (shared.kind !== 'route') return;
    expect(shared.route.id).not.toBe('r1');
    expect(shared.route.name).toBe(route.name);
    expect(shared.route.difficulty).toBe('hard');
    expect(shared.route.avoid).toBeUndefined();
    const sansPeage = parseGroadFile(toGroadFile({ kind: 'route', route: { ...route, avoid: { tolls: true, motorways: false } } }), newId, 10);
    if (sansPeage.kind !== 'route') throw new Error('route attendue');
    expect(sansPeage.route.avoid).toEqual({ tolls: true });
    expect(shared.route.legs?.[0].surface).toEqual([
      [0, 'road'],
      [1000, 'track'],
    ]);
    expect(shared.route.events?.[0].label).toBe('Pente 18 %');
    expect(shared.route.identity?.glyph).toBe('🚙');
    expect(shared.route.pois?.[0]).toMatchObject({ kind: 'fuel', name: 'Station <Avia>' });
    expect(shared.route.createdAt).toBe(10);
    // Les statistiques sont recalculées, pas reprises du fichier.
    expect(shared.route.stats.distanceM).toBeGreaterThan(3000);
    expect(shared.route.stats.distanceM).not.toBe(3600);
  });

  it('conserve les types de voie fins et ignore un type inconnu', () => {
    const fine: Route = {
      ...route,
      legs: [
        {
          ...route.legs![0],
          split: { road: 100, track: 0, path: 0, gravel: 900, rough: 50, cobble: -5 },
          surface: [
            [0, 'road'],
            [100, 'gravel'],
            [1000, 'rough'],
            [1050, 'lave' as never],
          ],
        },
      ],
    };
    const shared = parseGroadFile(toGroadFile({ kind: 'route', route: fine }), newId, 10);
    if (shared.kind !== 'route') throw new Error('route attendue');
    const leg = shared.route.legs![0];
    expect(leg.split).toEqual({ road: 100, track: 0, path: 0, gravel: 900, rough: 50 });
    expect(leg.surface?.map(([, kind]) => kind)).toEqual(['road', 'gravel', 'rough']);
  });

  it('relit une trace et recalcule ses statistiques', () => {
    const shared = parseGroadFile(toGroadFile({ kind: 'track', track }), newId);
    expect(shared.kind).toBe('track');
    if (shared.kind !== 'track') return;
    expect(shared.track.points).toHaveLength(4);
    expect(shared.track.breaks).toEqual([2]);
    expect(shared.track.stats.distanceM).toBeGreaterThan(0);
  });

  it('refuse un fichier étranger ou abîmé', () => {
    expect(() => parseGroadFile('pas du json', newId)).toThrow(ImportError);
    expect(() => parseGroadFile('{"format":"autre"}', newId)).toThrow(ImportError);
    expect(() => parseGroadFile('{"format":"offroad-nav","version":99}', newId)).toThrow(/Version/);
    expect(() => parseGroadFile('{"format":"offroad-nav","version":1,"kind":"route","route":{"activity":"4x4","points":[]}}', newId)).toThrow(ImportError);
  });

  it('écarte les données douteuses', () => {
    const hostile = {
      ...route,
      activity: '4x4',
      points: [
        [7.18, 47.19],
        [999, 999],
        [7.2, 47.22],
      ],
      identity: { color: 'red; background:url(x)', symbol: 'star', logo: 'javascript:alert(1)' },
      pois: [{ kind: 'inconnu', name: 'x'.repeat(500), lngLat: [7.19, 47.2] }, { kind: 'fuel', lngLat: 'non' }],
      events: [{ kind: 'pirate', level: 9, distanceM: 1, lengthM: 1, lngLat: [7, 47], label: 'x' }],
    };
    const shared = parseGroadFile(JSON.stringify({ format: 'offroad-nav', version: 1, kind: 'route', route: hostile }), newId);
    if (shared.kind !== 'route') throw new Error('route attendue');
    expect(shared.route.points).toHaveLength(2);
    expect(shared.route.identity).toBeUndefined();
    expect(shared.route.pois).toHaveLength(1);
    expect(shared.route.pois?.[0].kind).toBe('other');
    expect(shared.route.pois?.[0].name).toHaveLength(80);
    expect(shared.route.events).toEqual([]);
  });

  it("n'accepte qu'un logo PNG intégré", () => {
    const base = { ...route, identity: { color: '#112233', symbol: 'star', logo: 'data:image/png;base64,AAAA' } };
    const shared = parseGroadFile(JSON.stringify({ format: 'offroad-nav', version: 1, kind: 'route', route: base }), newId);
    if (shared.kind !== 'route') throw new Error('route attendue');
    expect(shared.route.identity?.logo).toBe('data:image/png;base64,AAAA');
  });

  it('relit notes, commentaires du road book et noms d’étapes, en les assainissant', () => {
    const rich = {
      ...route,
      notes: `  Gué à sec en été\n${'x'.repeat(5000)}`,
      rbNotes: { 'turn-420': 'Attention gravier', '__proto__': 'x', 'clé invalide !': 'x', 'via-1': '   ', 'att-ford-900': 'y'.repeat(1000) },
      stepNames: ['Col de la Croix', 42, '', null],
    };
    const shared = parseGroadFile(JSON.stringify({ format: 'offroad-nav', version: 1, kind: 'route', route: rich }), newId);
    if (shared.kind !== 'route') throw new Error('route attendue');
    expect(shared.route.notes?.startsWith('Gué à sec')).toBe(true);
    expect(shared.route.notes?.length).toBeLessThanOrEqual(4000);
    expect(Object.keys(shared.route.rbNotes ?? {}).sort()).toEqual(['att-ford-900', 'turn-420']);
    expect(shared.route.rbNotes?.['att-ford-900']).toHaveLength(300);
    expect(shared.route.stepNames).toEqual(['Col de la Croix', null, null, null]);
  });

  it('ramène un ancien véhicule (SSV) au plus proche, et garde le quad', () => {
    const old = { ...route, activity: 'ssv' };
    const shared = parseGroadFile(JSON.stringify({ format: 'offroad-nav', version: 1, kind: 'route', route: old }), newId);
    if (shared.kind !== 'route') throw new Error('route attendue');
    expect(shared.route.activity).toBe('4x4');
    const quad = parseGroadFile(JSON.stringify({ format: 'offroad-nav', version: 1, kind: 'route', route: { ...route, activity: 'quad' } }), newId);
    if (quad.kind !== 'route') throw new Error('route attendue');
    expect(quad.route.activity).toBe('quad');
  });
});
