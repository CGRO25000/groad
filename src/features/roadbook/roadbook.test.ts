import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import { buildRoadbook, kmLabel, longestFuelGapM, roadbookHtml } from './roadbook';
import { drawnAngle, tulipSvg } from './tulip';

const KM = 1 / 111.195;
const east = (km: number) => (km * KM) / Math.cos((47 * Math.PI) / 180);

// Tracé en L : 2 km vers le nord puis 2 km vers l'est, une piste au milieu.
const coords: [number, number][] = [
  [7, 47],
  [7, 47 + 1 * KM],
  [7, 47 + 2 * KM],
  [7 + east(1), 47 + 2 * KM],
  [7 + east(2), 47 + 2 * KM],
];

const route = {
  id: 'r',
  name: 'Col <1> & "co"',
  activity: 'moto',
  points: [coords[0], coords[4]],
  closed: false,
  difficulty: 'hard',
  legs: [
    {
      coords,
      split: { road: 2000, track: 2000, path: 0 },
      surface: [
        [0, 'road'],
        [2000, 'track'],
      ],
      events: [{ kind: 'barrier', level: 2, distanceM: 2500, lengthM: 0, lngLat: coords[3], label: 'Barrière' }],
    },
  ],
  pois: [{ id: 'p', kind: 'fuel', name: 'Station <X>', lngLat: [7.0002, 47 + 0.5 * KM], note: 'Ouvert 24 h' }],
  stats: { distanceM: 4000, ascentM: 120, descentM: 40, minEleM: 600, maxEleM: 720, durationS: 3600 },
  profile: { stepM: 1000, ele: [600, 650, 700, 720, 710] },
  createdAt: Date.UTC(2026, 11, 20),
  updatedAt: Date.UTC(2026, 11, 20),
} as unknown as Route;

describe('road book rallye', () => {
  const book = buildRoadbook(route);

  it('ordonne indications, passages et points d’intérêt le long du trajet', () => {
    const distances = book.rows.map((r) => r.distanceM);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
    expect(book.rows[0]).toMatchObject({ kind: 'step', stepKind: 'start', text: 'Départ', partialM: 0 });
    expect(book.rows.at(-1)).toMatchObject({ kind: 'step', stepKind: 'end', text: 'Arrivée' });
    expect(book.rows.some((r) => r.kind === 'attention' && r.text === 'Barrière' && r.danger === 2)).toBe(true);
    const poi = book.rows.find((r) => r.kind === 'poi');
    expect(poi?.text).toBe('Station <X>');
    expect(poi?.poiKind).toBe('fuel');
    expect(poi?.distanceM).toBeCloseTo(500, -2);
    expect(poi?.detail).toContain('Ouvert 24 h');
  });

  it('donne à chaque ligne sa distance partielle', () => {
    book.rows.forEach((row, i) => {
      if (i > 0) expect(row.partialM).toBeCloseTo(row.distanceM - book.rows[i - 1].distanceM, 6);
    });
  });

  it('mesure le cap de sortie et l’écart du virage', () => {
    expect(book.rows[0].capDeg).toBeCloseTo(0, 0);
    const turn = book.rows.find((r) => r.stepKind === 'turn');
    expect(turn).toBeDefined();
    expect(turn!.deltaDeg!).toBeGreaterThan(60);
    expect(turn!.capDeg!).toBeCloseTo(90, 0);
    expect(book.rows.at(-1)!.capDeg).toBeCloseTo(90, 0);
  });

  it('indique le type de voie et l’altitude à chaque ligne', () => {
    expect(book.rows.at(-1)!.surface).toBe('track');
    expect(book.rows[0].surface).toBe('road');
    expect(book.rows.at(-1)!.eleM!).toBeGreaterThan(600);
  });

  it('résume le parcours et le carburant', () => {
    const value = (label: string) => book.summary.find((s) => s.label === label)?.value;
    expect(value('Niveau voulu')).toBe('Difficile');
    expect(value('Terrain')).toBe('50 %');
    expect(value('Difficulté')).toBeDefined();
    expect(book.fuel.stations).toBe(1);
    expect(book.fuel.longestGapM!).toBeGreaterThan(3000);
    expect(value('Sans carburant')).toContain('max.');
  });

  it('produit un document HTML dont le texte est échappé, avec schémas et caps', () => {
    const html = roadbookHtml(book);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Col &lt;1&gt; &amp; &quot;co&quot;');
    expect(html).toContain('Station &lt;X&gt;');
    expect(html).not.toContain('<X>');
    expect(html).toContain('class="tulip"');
    expect(html).toContain('90°');
    expect(html).toContain('data-d="0"');
    expect(html).not.toContain('<script');
  });
});

describe('repères posés en roulant', () => {
  const marks = [
    { id: 'near', kind: 'danger' as const, lngLat: [7.0001, 47 + 1.5 * KM] as [number, number], note: 'Ravin à gauche', at: Date.UTC(2026, 5, 1, 10, 30) },
    { id: 'far', kind: 'water' as const, lngLat: [7.05, 47 + 0.5 * KM] as [number, number], at: Date.UTC(2026, 5, 1, 11, 0) },
  ];

  it('ajoute au road book les repères proches du tracé, avec leur note', () => {
    const rows = buildRoadbook(route, marks).rows.filter((r) => r.kind === 'mark');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: 'mark-near', text: 'Danger', markKind: 'danger' });
    expect(rows[0].detail).toContain('Ravin à gauche');
    expect(rows[0].distanceM).toBeCloseTo(1500, -2);
  });

  it('garde les lignes dans l’ordre du trajet', () => {
    const distances = buildRoadbook(route, marks).rows.map((r) => r.distanceM);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
  });

  it('sans repère, le road book est inchangé', () => {
    expect(buildRoadbook(route).rows.some((r) => r.kind === 'mark')).toBe(false);
  });
});

describe('carburant', () => {
  it('trouve le plus long tronçon sans carburant, départ et arrivée compris', () => {
    expect(longestFuelGapM([], 100_000)).toBeNull();
    expect(longestFuelGapM([30_000], 100_000)).toBe(70_000);
    expect(longestFuelGapM([60_000, 20_000], 100_000)).toBe(40_000);
  });

  it('écrit les distances en kilomètres avec une virgule', () => {
    expect(kmLabel(12_340)).toBe('12,3');
    expect(kmLabel(0)).toBe('0,0');
  });
});

describe('tulipe', () => {
  it('dessine un virage vers la droite à droite, et vers la gauche à gauche', () => {
    const x2 = (svg: string) => Number(/<line x1="30" y1="32" x2="([\d.-]+)"/.exec(svg)?.[1]);
    expect(x2(tulipSvg({ kind: 'step', stepKind: 'turn', deltaDeg: 90 }))).toBeGreaterThan(30);
    expect(x2(tulipSvg({ kind: 'step', stepKind: 'turn', deltaDeg: -90 }))).toBeLessThan(30);
    expect(x2(tulipSvg({ kind: 'step', stepKind: 'turn', deltaDeg: 0 }))).toBeCloseTo(30, 5);
  });

  it('pointille la sortie sur piste et sentier', () => {
    expect(tulipSvg({ kind: 'step', stepKind: 'turn', deltaDeg: 45, surface: 'track' })).toContain('stroke-dasharray');
    expect(tulipSvg({ kind: 'step', stepKind: 'turn', deltaDeg: 45, surface: 'road' })).not.toContain('stroke-dasharray');
  });

  it('marque le niveau de danger par des points d’exclamation', () => {
    expect(tulipSvg({ kind: 'attention', danger: 3 })).toContain('!!!');
    expect(tulipSvg({ kind: 'attention', danger: 1 })).not.toContain('!!');
  });

  it('garde un demi-tour lisible', () => {
    expect(drawnAngle(180)).toBe(155);
    expect(drawnAngle(-170)).toBe(-155);
    expect(drawnAngle(40)).toBe(40);
  });
});
