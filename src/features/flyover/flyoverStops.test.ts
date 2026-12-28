import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '@/features/analysis/types';
import type { Instruction } from '@/features/navigation/types';
import type { Poi } from '@/features/poi/poi';
import type { Series } from '@/features/routes/profileSeries';
import type { LngLat } from '@/lib/geo';
import { haversineM } from '@/lib/geo';
import { flyPath } from './flyoverMath';
import { buildStops, fuelGapM, groupStops, hudAt, placeToStops, slopeAt, slopeLabels, slopeLines, slopeProfile, sortStops, type HudModel } from './flyoverStops';
import { placeClassOf, placeStops, type FoundPlace } from './places';

// Route droite vers l'est d'environ 7,6 km, un point tous les 100 m.
const coords: LngLat[] = Array.from({ length: 77 }, (_, i) => [7 + i * 0.00132, 47]);
const path = flyPath(coords);
const at = (lng: number, dLat = 0): LngLat => [lng, 47 + dLat];

describe('lieux traversés', () => {
  it('reconnaît les classes de lieux et rien d’autre', () => {
    expect(placeClassOf('village')).toBe('village');
    expect(placeClassOf('country')).toBeNull();
    expect(placeClassOf('toString')).toBeNull();
    expect(placeClassOf(undefined)).toBeNull();
  });

  it('place chaque lieu le long du tracé, dans l’ordre', () => {
    const found: FoundPlace[] = [
      { name: 'Corgémont', cls: 'village', lngLat: at(7.08) },
      { name: 'Sonceboz', cls: 'village', lngLat: at(7.02, 0.003) },
    ];
    const stops = placeStops(path, found);
    expect(stops.map((s) => s.name)).toEqual(['Sonceboz', 'Corgémont']);
    expect(stops[0].alongM).toBeLessThan(stops[1].alongM);
    expect(stops[0].offM).toBeCloseTo(333, -1);
    expect(stops[1].alongM).toBeCloseTo(haversineM(coords[0], at(7.08)), -1);
  });

  it('écarte les lieux trop loin du tracé pour leur taille', () => {
    const far = 0.015; // environ 1,7 km
    const stops = placeStops(path, [
      { name: 'Hameau lointain', cls: 'hamlet', lngLat: at(7.03, far) },
      { name: 'Village lointain', cls: 'village', lngLat: at(7.05, far) },
      { name: 'Ville voisine', cls: 'city', lngLat: at(7.08, far) },
    ]);
    expect(stops.map((s) => s.name)).toEqual(['Ville voisine']);
  });

  it('ne garde qu’un lieu par nom, le plus proche, et le plus important de deux voisins', () => {
    const stops = placeStops(path, [
      { name: 'Bienne', cls: 'city', lngLat: at(7.03, 0.01) },
      { name: 'Bienne', cls: 'city', lngLat: at(7.03, 0.002) },
      { name: 'Quartier', cls: 'suburb', lngLat: at(7.032, 0.001) },
      { name: 'Loin', cls: 'village', lngLat: at(7.07) },
    ]);
    // « Quartier » est à moins de 600 m de « Bienne » : la ville l'emporte.
    expect(stops.map((s) => s.name)).toEqual(['Bienne', 'Loin']);
    expect(stops[0].offM).toBeLessThan(300);
  });

  it('ne trouve rien sans lieux ni tracé', () => {
    expect(placeStops(path, [])).toEqual([]);
    expect(placeStops(flyPath([[7, 47]]), [{ name: 'X', cls: 'city', lngLat: at(7) }])).toEqual([]);
  });
});

const instruction = (id: string, distanceM: number, kind: Instruction['kind'], text: string): Instruction => ({ id, kind, distanceM, lngLat: at(7 + distanceM * 0.0000132), text, turn: kind === 'turn' ? 'left' : undefined });
const event = (kind: TraceEvent['kind'], level: TraceEvent['level'], lng: number, label: string, lengthM = 0, dLat = 0): TraceEvent => ({ kind, level, distanceM: 0, lengthM, lngLat: at(lng, dLat), label });
const poi = (id: string, lng: number, dLat = 0): Poi => ({ id, kind: 'fuel', name: `Station ${id}`, lngLat: at(lng, dLat) });

describe('jalons du trajet', () => {
  const built = buildStops({
    path,
    instructions: [instruction('start', 0, 'start', 'Départ'), instruction('t1', 1500, 'turn', 'Tournez à gauche'), instruction('end', 7600, 'end', 'Arrivée')],
    events: [event('steep', 3, 7.04, 'Pente 18 %', 300), event('barrier', 1, 7.06, 'Barrière'), event('rough', 2, 7.05, 'Loin du tracé', 0, 0.01)],
    pois: [poi('a', 7.03, 0.002), poi('b', 7.07, 0.05)],
    marks: [
      { id: 'm1', kind: 'danger', lngLat: at(7.02), at: 0 },
      { id: 'm2', kind: 'view', lngLat: at(7.045, 0.0002), at: 0 },
      { id: 'm3', kind: 'view', lngLat: at(7.045, 0.002), at: 0 },
    ],
  });
  const stops = sortStops([...built.stops, ...placeToStops(placeStops(path, [{ name: 'Sonceboz', cls: 'village', lngLat: at(7.01) }]))]);
  const events = built.events;

  it('les range par distance, avec la localité, les directions, les passages et les intérêts', () => {
    const distances = stops.map((s) => s.distanceM);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
    expect(stops.map((s) => s.kind)).toEqual(expect.arrayContaining(['place', 'turn', 'step', 'alert', 'poi']));
    expect(stops.find((s) => s.id === 'turn-t1')?.turn).toBe('left');
    expect(stops.find((s) => s.kind === 'step')?.label).toBe('Arrivée');
  });

  it('écarte ce qui est trop loin du tracé, et ne répète pas le départ', () => {
    expect(events.map((e) => e.label)).toEqual(['Pente 18 %', 'Barrière']);
    expect(stops.some((s) => s.label === 'Loin du tracé')).toBe(false);
    expect(stops.some((s) => s.id === 'poi-b')).toBe(false);
    expect(stops.some((s) => s.label === 'Départ')).toBe(false);
    expect(stops.find((s) => s.id === 'mark-m3')).toBeUndefined();
  });

  it('range les repères dangereux parmi les passages, les autres parmi les intérêts', () => {
    expect(stops.find((s) => s.id === 'mark-m1')).toMatchObject({ kind: 'alert', level: 2 });
    expect(stops.find((s) => s.id === 'mark-m2')?.kind).toBe('poi');
    expect(stops.filter((s) => s.eventIndex !== undefined).map((s) => s.eventIndex)).toEqual([0, 1]);
  });

  it('mesure le plus long tronçon sans carburant', () => {
    expect(fuelGapM(stops, path.totalM)).toBeCloseTo(path.totalM - 2275, -1);
    expect(fuelGapM(stops.filter((s) => s.poiKind !== 'fuel'), path.totalM)).toBeNull();
  });

  describe('affichage tête haute', () => {
    const series: Series = {
      dist: Array.from({ length: 77 }, (_, i) => i * 100),
      ele: Array.from({ length: 77 }, (_, i) => 500 + (i < 30 ? i * 10 : 300 - (i - 30) * 2)),
      coords,
    };
    const slope = slopeProfile(series);
    const model: HudModel = { totalM: path.totalM, groups: groupStops(stops), slope, surface: [[0, 'road'], [4000, 'track']] };

    it('donne la pente, l’altitude et la voie à la position', () => {
      const hud = hudAt(model, 1000);
      expect(hud.slopePct).toBeCloseTo(10, 0);
      expect(hud.eleM).toBeCloseTo(600, 0);
      expect(hud.surface).toBe('road');
      expect(hudAt(model, 5000).surface).toBe('track');
      expect(hudAt(model, 5000).slopePct).toBeCloseTo(-2, 0);
      expect(hud.remainingM).toBeCloseTo(path.totalM - 1000, 0);
    });

    it('annonce la prochaine direction et l’arrivée ensuite', () => {
      expect(hudAt(model, 100).direction?.stop.id).toBe('turn-t1');
      expect(hudAt(model, 100).direction?.distanceM).toBeCloseTo(1400, 0);
      expect(hudAt(model, 3000).direction?.stop.kind).toBe('step');
    });

    it('dit traverser une localité, puis annonce la suivante', () => {
      const inside = hudAt(model, 900);
      expect(inside.place).toMatchObject({ inside: true });
      expect(inside.place?.stop.label).toBe('Sonceboz');
      const after = hudAt(model, 3000);
      expect(after.place).toBeNull();
    });

    it('signale le passage où l’on est, puis le prochain à moins de 5 km', () => {
      const early = hudAt(model, 100);
      expect(early.alert?.stop.label).toBe('Danger');
      const inside = hudAt(model, 3100);
      expect(inside.alert?.stop.label).toBe('Pente 18 %');
      expect(inside.alert?.distanceM).toBeLessThanOrEqual(0.001);
      expect(hudAt(model, 7000).alert).toBeNull();
    });

    it('annonce le prochain point d’intérêt à moins de 3 km', () => {
      expect(hudAt(model, 1800).poi?.stop.label).toBe('Station a');
      expect(hudAt(model, 7000).poi).toBeNull();
    });

    it('fonctionne sans profil d’altitude', () => {
      const bare = hudAt({ ...model, slope: null }, 1000);
      expect(bare.slopePct).toBeNull();
      expect(bare.eleM).toBeNull();
    });
  });
});

describe('pentes', () => {
  // Plat, puis une montée à 12 % sur 600 m, puis une descente à 15 % sur 400 m.
  const dist = Array.from({ length: 31 }, (_, i) => i * 100);
  const ele = dist.map((d) => (d < 1000 ? 500 : d < 1600 ? 500 + (d - 1000) * 0.12 : Math.max(500, 572 - (d - 1600) * 0.15)));
  const profile = slopeProfile({ dist, ele, coords: dist.map((d): LngLat => [7 + d * 0.0000132, 47]) });

  it('mesure la pente à une distance', () => {
    expect(slopeAt(profile, 500)).toBeCloseTo(0, 0);
    expect(slopeAt(profile, 1300)).toBeCloseTo(12, 0);
  });

  it('découpe le tracé par niveau de pente, couleur à l’appui', () => {
    const lines = slopeLines(profile);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines[0].color).toBe('#94a3b8');
    expect(lines.some((l) => l.color === '#f97316')).toBe(true);
    expect(lines.every((l) => l.coords.length >= 2)).toBe(true);
  });

  it('étiquette les tronçons raides, montée comme descente', () => {
    const labels = slopeLabels(profile);
    expect(labels.map((l) => l.text)).toEqual(expect.arrayContaining(['+12 %']));
    expect(labels.some((l) => l.text.startsWith('−'))).toBe(true);
    expect(slopeLabels(profile, 30)).toEqual([]);
    expect(slopeLabels(profile, 10, 100, 1)).toHaveLength(1);
  });

  it('ne prend pas une erreur du modèle de terrain (raccord de tuiles) pour une pente', () => {
    const d = Array.from({ length: 21 }, (_, i) => i * 100);
    // Une marche de 400 m entre deux échantillons : 400 % de pente apparente.
    const glitch = slopeProfile({ dist: d, ele: d.map((m) => (m < 1000 ? 500 : 900)), coords: d.map((m): LngLat => [7 + m * 0.0000132, 47]) });
    expect(slopeLabels(glitch)).toEqual([]);
    const model: HudModel = { totalM: 2000, groups: groupStops([]), slope: glitch, surface: [] };
    expect(Math.abs(hudAt(model, 1000).slopePct!)).toBeLessThanOrEqual(60);
  });
});
