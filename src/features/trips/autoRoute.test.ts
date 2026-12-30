import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoutedLeg } from '@/features/routing/types';
import { haversineM, type LngLat } from '@/lib/geo';
import type { Trip } from './types';

const mocks = vi.hoisted(() => ({
  fetchLeg: vi.fn(),
  fetchElevations: vi.fn(),
  searchInTiles: vi.fn(),
}));

vi.mock('@/features/routing/brouter', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/features/routing/brouter')>()), fetchLeg: mocks.fetchLeg }));
vi.mock('@/features/elevation/terrarium', () => ({ fetchElevations: mocks.fetchElevations }));
vi.mock('@/features/poi/poiTiles', () => ({ searchInTiles: mocks.searchInTiles, searchTilesFor: () => [] }));

const { RoutingError } = await import('@/features/routing/brouter');
const { AutoPlanError, autoSignature, computeAutoPlan } = await import('./autoRoute');
const { buildDayRoute, dayPois, dayRouteName } = await import('./autoApply');

const KM = 1 / 111.195;
const east = (km: number): number => 7 + (km * KM) / Math.cos((47 * Math.PI) / 180);
const pt = (km: number, offsetM = 0): LngLat => [east(km), 47 + offsetM / 111_195];

// Le « serveur » trace une droite entre les deux lieux.
function straightLeg(from: LngLat, to: LngLat): RoutedLeg {
  const coords = Array.from({ length: 21 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / 20, from[1] + ((to[1] - from[1]) * i) / 20] as LngLat);
  const distanceM = haversineM(from, to);
  return { coords, distanceM, split: { road: distanceM * 0.7, track: distanceM * 0.3, path: 0 }, surface: [[0, 'road'], [distanceM * 0.7, 'track']] };
}

const trip = (extra: Partial<Trip> = {}): Trip => ({
  id: 't',
  name: 'Tour',
  stageIds: [],
  maxHoursPerDay: 6,
  createdAt: 0,
  updatedAt: 0,
  waypoints: [
    { id: 'a', name: 'Bienne', lngLat: pt(0) },
    { id: 'b', name: 'Zermatt', lngLat: pt(300) },
  ],
  ...extra,
});

const input = (t: Trip) => ({ trip: t, activity: 'moto' as const, terrain: 70, vehicle: null, routerUrl: 'https://routeur.test/brouter' });
const noProgress = () => {};

// Lieux voisins du tracé : l'écart est de 550 m.
const place = (id: string, kind: string, name: string, km: number) => ({ id, kind, name, lngLat: pt(km, 550) });
const PLACES = [
  place('hotel-a', 'lodging', 'Hôtel A', 140),
  place('hotel-b', 'lodging', 'Hôtel B', 165),
  place('camp', 'camp', 'Camping du Lac', 150),
  place('cafe', 'food', 'Café du Col', 105),
  place('view', 'view', 'Belvédère', 56),
];

beforeEach(() => {
  mocks.fetchLeg.mockReset().mockImplementation(async (from: LngLat, to: LngLat) => straightLeg(from, to));
  mocks.fetchElevations.mockReset().mockImplementation(async (coords: LngLat[]) => coords.map(() => 500));
  mocks.searchInTiles.mockReset().mockImplementation(async (_tiles: unknown, kinds: ReadonlySet<string>) => PLACES.filter((p) => kinds.has(p.kind)));
});

describe('itinéraire automatique', () => {
  it('découpe en journées, choisit l’hébergement le plus proche de la coupure et place les pauses', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    expect(result.days).toHaveLength(2);
    expect(result.totalM).toBeCloseTo(300_000, -3);
    expect(result.elevation).toBe(true);
    expect(result.places).toBe(true);

    const [first, second] = result.days;
    // Coupure idéale à 150 km : l'hôtel à 140 km est plus proche que l'hôtel à 165 km ou le camping.
    expect(first.stay?.name).toBe('Hôtel A');
    expect(first.toM).toBeCloseTo(140_000, -3);
    expect(first.to.name).toBe('Hôtel A');
    expect(second.from.name).toBe('Hôtel A');
    expect(second.to.name).toBe('Zermatt');
    expect(second.stay).toBeNull();
    expect(second.fromM).toBe(first.toM);
    expect(second.driveS / 3600).toBeLessThanOrEqual(6.001);
    expect(first.driveS / 3600).toBeLessThanOrEqual(6.001);

    expect(first.stops.map((s) => s.kind)).toEqual(['rest', 'lunch']);
    expect(first.stops[0].place?.name).toBe('Belvédère');
    expect(first.stops[1].place?.name).toBe('Café du Col');
    expect(first.stops[1].at).toMatch(/^\d\d:\d\d$/);
    expect(first.startTime).toBe('08:30');
    expect(first.suggestedStart).toBeNull();
  });

  it('suit un lieu saisi proche de la coupure et une nuit imposée', async () => {
    const waypoints = [
      { id: 'a', name: 'Bienne', lngLat: pt(0) },
      { id: 'b', name: 'Chamonix', lngLat: pt(130) },
      { id: 'c', name: 'Aoste', lngLat: pt(250) },
      { id: 'd', name: 'Zermatt', lngLat: pt(300) },
    ];
    const snapped = await computeAutoPlan(input(trip({ waypoints })), new AbortController().signal, noProgress);
    expect(snapped.days[0].to.name).toBe('Chamonix');
    expect(snapped.days[0].toM).toBeCloseTo(130_000, -3);

    const forced = await computeAutoPlan(input(trip({ waypoints: waypoints.map((w) => (w.id === 'c' ? { ...w, overnight: true } : w)) })), new AbortController().signal, noProgress);
    expect(forced.days.some((d) => d.to.name === 'Aoste')).toBe(true);
    for (const day of forced.days) expect(day.driveS / 3600).toBeLessThanOrEqual(6.001);
  });

  it('fonctionne hors connexion : trajet calculé, repères posés sans nom', async () => {
    mocks.searchInTiles.mockRejectedValue(new Error('Cartes injoignables'));
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    expect(result.days).toHaveLength(2);
    expect(result.places).toBe(false);
    expect(result.days[0].stay).toBeNull();
    expect(result.days[0].stops.every((s) => s.place === null)).toBe(true);
    expect(result.days[0].notes).toEqual([]);
  });

  it('continue sans altitudes', async () => {
    mocks.fetchElevations.mockRejectedValue(new Error('hors ligne'));
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    expect(result.elevation).toBe(false);
    expect(result.days).toHaveLength(2);
  });

  it('nomme l’étape dont l’itinéraire est impossible', async () => {
    mocks.fetchLeg.mockRejectedValue(new RoutingError('no-route', 'Aucun chemin trouvé entre ces points pour ce véhicule.'));
    await expect(computeAutoPlan(input(trip()), new AbortController().signal, noProgress)).rejects.toThrow(/Bienne → Zermatt : Aucun chemin trouvé/);
    await expect(computeAutoPlan(input(trip({ waypoints: [] })), new AbortController().signal, noProgress)).rejects.toBeInstanceOf(AutoPlanError);
  });

  it('s’arrête quand on annule', async () => {
    const controller = new AbortController();
    mocks.fetchLeg.mockImplementation(async () => {
      controller.abort();
      throw new DOMException('annulé', 'AbortError');
    });
    await expect(computeAutoPlan(input(trip()), controller.signal, noProgress)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('une proposition est périmée dès qu’un lieu ou un réglage change', () => {
    const t = trip();
    const base = autoSignature(t, 'moto', 70, null);
    expect(autoSignature({ ...t }, 'moto', 70, null)).toBe(base);
    expect(autoSignature({ ...t, maxHoursPerDay: 4 }, 'moto', 70, null)).not.toBe(base);
    expect(autoSignature(t, 'vtt', 70, null)).not.toBe(base);
    expect(autoSignature(t, 'moto', 50, null)).not.toBe(base);
    expect(autoSignature({ ...t, waypoints: t.waypoints?.slice().reverse() }, 'moto', 70, null)).not.toBe(base);
    expect(autoSignature({ ...t, waypoints: t.waypoints?.map((w) => ({ ...w, name: 'Autre nom' })) }, 'moto', 70, null)).toBe(base);
  });

  it('une proposition est aussi périmée quand les péages ou autoroutes évités changent', () => {
    const t = trip();
    const base = autoSignature(t, 'moto', 70, null);
    expect(autoSignature(t, 'moto', 70, null, {})).toBe(base);
    expect(autoSignature(t, 'moto', 70, null, { tolls: false })).toBe(base);
    expect(autoSignature(t, 'moto', 70, null, { tolls: true })).not.toBe(base);
    expect(autoSignature(t, 'moto', 70, null, { tolls: true })).not.toBe(autoSignature(t, 'moto', 70, null, { motorways: true }));
  });

  it('transmet les péages et autoroutes évités au profil de calcul et au résultat', async () => {
    const result = await computeAutoPlan({ ...input(trip()), avoid: { tolls: true } }, new AbortController().signal, noProgress);
    expect(result.avoid).toEqual({ tolls: true });
    expect(result.signature).toBe(autoSignature(trip(), 'moto', 70, null, { tolls: true }));
    const plain = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    expect(plain.avoid).toBeUndefined();
  });
});

describe('parcours d’une journée', () => {
  it('découpe le tracé sans le déformer : départ, arrivée, types de voie, repères', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const routes = [];
    for (const day of result.days) routes.push(await buildDayRoute(result, day, `d${day.index}`, undefined, 1000));

    const [first, second] = routes;
    expect(first.name).toBe('Jour 1 · Bienne → Hôtel A');
    expect(second.name).toBe('Jour 2 · Hôtel A → Zermatt');
    expect(haversineM(first.points[0], pt(0))).toBeLessThan(5);
    expect(haversineM(first.points.at(-1)!, second.points[0])).toBeLessThan(5);
    expect(haversineM(second.points.at(-1)!, pt(300))).toBeLessThan(5);
    expect(first.stats.distanceM).toBeCloseTo(140_000, -3);
    expect(first.stats.distanceM + second.stats.distanceM).toBeCloseTo(300_000, -3);
    expect(first.legs).toHaveLength(1);
    const split = first.legs![0].split!;
    expect(split.road + split.track + split.path).toBeCloseTo(first.stats.distanceM, -3);
    expect(first.profile).not.toBeNull();
    expect(first.activity).toBe('moto');
  });

  it('pose les pauses et la nuit comme repères reconnaissables', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const pois = dayPois(result.days[0]);
    expect(pois.map((p) => p.id)).toEqual(['brk-0-0', 'brk-0-1', 'stay-0']);
    expect(pois[1]).toMatchObject({ kind: 'food', name: 'Café du Col' });
    expect(pois[1].note).toMatch(/^Déjeuner ≈ \d+ min · vers \d\d:\d\d$/);
    expect(pois[2]).toMatchObject({ kind: 'lodging', name: 'Hôtel A', note: 'Nuit proposée' });
    expect(dayRouteName({ ...result.days[0], index: 2 })).toBe('Jour 3 · Bienne → Hôtel A');
  });

  it('un nouveau calcul garde les repères posés à la main sur le parcours', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const previous = await buildDayRoute(result, result.days[0], 'd0', undefined, 1000);
    const edited = { ...previous, notes: 'Col fermé', pois: [{ id: 'mine', kind: 'view' as const, name: 'Mon coin', lngLat: pt(10) }, ...(previous.pois ?? [])] };
    const again = await buildDayRoute(result, result.days[0], 'd0', edited, 2000);
    expect(again.notes).toBe('Col fermé');
    expect(again.createdAt).toBe(1000);
    expect(again.pois?.map((p) => p.id)).toEqual(['mine', 'brk-0-0', 'brk-0-1', 'stay-0']);
  });
});
