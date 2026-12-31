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
const { AutoPlanError, autoSignature, computeAutoPlan, routeSignature } = await import('./autoRoute');
const { buildDayRoute, dayPois, dayRouteName, waypointNote } = await import('./autoApply');
const { waypointPoiId } = await import('./autoPlan');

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

    expect(first.stops).toEqual([]);
    expect(first.startTime).toBe('08:30');
    expect(first.suggestedStart).toBeNull();
  });

  it('transforme pauses et nuits proposées en sous-étapes par lesquelles le trajet passe', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const proposed = result.waypoints.filter((w) => w.auto);
    expect(result.waypoints[0].id).toBe('a');
    expect(result.waypoints.at(-1)!.id).toBe('b');
    // Première journée : une pause, le repas, puis l'hôtel où elle se termine.
    expect(proposed.slice(0, 3).map((w) => [w.name, w.auto, w.poi])).toEqual([
      ['Belvédère', 'stop', 'view'],
      ['Café du Col', 'stop', 'food'],
      ['Hôtel A', 'stay', 'lodging'],
    ]);
    expect(proposed[2]).toMatchObject({ endsDay: true, note: 'Nuit proposée' });
    expect(proposed[1].pauseMin).toBeGreaterThanOrEqual(10);
    // Le tracé passe vraiment par ces lieux : chacun est une étape de la demande d'itinéraire.
    const requested = mocks.fetchLeg.mock.calls.flatMap((call) => [call[0] as LngLat, call[1] as LngLat]);
    for (const w of proposed.slice(0, 3)) expect(requested.some((p) => haversineM(p, w.lngLat) < 1)).toBe(true);
    expect(result.signature).toBe(autoSignature(trip(), 'moto', 70, null));
    expect(result.routeSignature).toBe(routeSignature(result.waypoints));
  });

  it('sans propositions : un nouveau tracé suit les sous-étapes actuelles sans chercher d’autres lieux', async () => {
    const planned = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const searches = mocks.searchInTiles.mock.calls.length;
    const stay = planned.waypoints.find((w) => w.auto === 'stay')!;
    // L'utilisateur déplace l'hôtel de 30 km : la journée se termine là où il est maintenant.
    const moved = planned.waypoints.map((w) => (w.id === stay.id ? { ...w, lngLat: pt(170, 550) } : w));
    const route = await computeAutoPlan({ ...input(trip({ waypoints: moved })), mode: 'route' }, new AbortController().signal, noProgress);
    expect(mocks.searchInTiles.mock.calls.length).toBe(searches);
    expect(route.days).toHaveLength(2);
    expect(route.days[0].toM).toBeCloseTo(170_000, -3);
    expect(route.days[0].stay?.name).toBe('Hôtel A');
    expect(route.routeSignature).toBe(routeSignature(moved));
    expect(route.signature).toBe(planned.signature);
  });

  it('un nouveau calcul complet remplace les propositions, sauf celles que l’utilisateur a modifiées', async () => {
    const planned = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const cafe = planned.waypoints.find((w) => w.name === 'Café du Col')!;
    const waypoints = planned.waypoints.map((w) => (w.id === cafe.id ? { ...w, name: 'Chez Marcel', kept: true } : w));
    const again = await computeAutoPlan(input(trip({ waypoints })), new AbortController().signal, noProgress);
    expect(again.waypoints.filter((w) => w.auto && w.kept).map((w) => w.name)).toEqual(['Chez Marcel']);
    // Un lieu où manger est déjà prévu : pas de deuxième repas proposé ce jour-là.
    const dayOne = again.waypoints.slice(0, again.waypoints.findIndex((w) => w.endsDay) + 1);
    expect(dayOne.filter((w) => w.poi === 'food')).toHaveLength(1);
    expect(again.waypoints.filter((w) => w.auto && !w.kept).every((w) => !planned.waypoints.some((p) => p.id === w.id))).toBe(true);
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
    expect(result.waypoints.filter((w) => w.auto === 'stop').every((w) => /^Pause/.test(w.name))).toBe(true);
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

describe('sans repasser deux fois au même endroit', () => {
  // Aller-retour : le retour reprend la route de l'aller, sauf quand le serveur reçoit des zones interdites.
  const loop = (extra: Partial<Trip> = {}) => trip({ waypoints: [{ id: 'a', name: 'Bienne', lngLat: pt(0) }, { id: 'b', name: 'Col', lngLat: pt(60) }, { id: 'c', name: 'Bienne', lngLat: pt(0, 20) }], ...extra });
  const detour = (from: LngLat, to: LngLat): RoutedLeg => {
    const middle: LngLat = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 3000 / 111_195];
    const coords = [from, ...Array.from({ length: 10 }, (_, i) => [from[0] + ((middle[0] - from[0]) * (i + 1)) / 10, from[1] + ((middle[1] - from[1]) * (i + 1)) / 10] as LngLat), ...Array.from({ length: 10 }, (_, i) => [middle[0] + ((to[0] - middle[0]) * (i + 1)) / 10, middle[1] + ((to[1] - middle[1]) * (i + 1)) / 10] as LngLat)];
    const distanceM = haversineM(from, middle) + haversineM(middle, to);
    return { coords, distanceM, split: { road: distanceM, track: 0, path: 0 }, surface: [[0, 'road']] };
  };
  const withNogos = (from: LngLat, to: LngLat, _spec: unknown, _url: unknown, _signal: unknown, _activity: unknown, options?: { nogos?: unknown[] }) => (options?.nogos?.length ? detour(from, to) : straightLeg(from, to));

  it('recalcule le tronçon qui reprend la route de l’aller en la contournant', async () => {
    mocks.fetchLeg.mockReset().mockImplementation(async (...args: Parameters<typeof withNogos>) => withNogos(...args));
    const result = await computeAutoPlan(input(loop()), new AbortController().signal, noProgress);
    const withZones = mocks.fetchLeg.mock.calls.filter((call) => (call[6] as { nogos?: unknown[] } | undefined)?.nogos?.length);
    expect(withZones).toHaveLength(1);
    expect(result.repeats).toEqual([]);
    expect(result.totalM).toBeGreaterThan(120_100);
  });

  it('garde le tronçon et le signale quand aucune autre route n’existe', async () => {
    mocks.fetchLeg.mockReset().mockImplementation(async (from: LngLat, to: LngLat, _s: unknown, _u: unknown, _g: unknown, _a: unknown, options?: { nogos?: unknown[] }) => {
      if (options?.nogos?.length) throw new RoutingError('no-route', 'Aucun chemin trouvé.');
      return straightLeg(from, to);
    });
    const result = await computeAutoPlan(input(loop()), new AbortController().signal, noProgress);
    expect(result.totalM).toBeCloseTo(120_000, -3);
    expect(result.repeats).toHaveLength(1);
    expect(result.repeats[0]).toMatch(/Col → Bienne : passage en double sur ≈ \d+ km/);
  });

  it('ne recalcule rien quand l’option est désactivée', async () => {
    mocks.fetchLeg.mockReset().mockImplementation(async (...args: Parameters<typeof withNogos>) => withNogos(...args));
    const result = await computeAutoPlan(input(loop({ noRepeat: false })), new AbortController().signal, noProgress);
    expect(mocks.fetchLeg.mock.calls.every((call) => !(call[6] as { nogos?: unknown[] } | undefined)?.nogos)).toBe(true);
    expect(result.repeats).toEqual([]);
    expect(result.totalM).toBeCloseTo(120_000, -3);
  });

  it('laisse une route droite tranquille : pas de recalcul', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    expect(mocks.fetchLeg.mock.calls.every((call) => !(call[6] as { nogos?: unknown[] } | undefined)?.nogos)).toBe(true);
    expect(result.repeats).toEqual([]);
  });

  it('l’option change l’empreinte du calcul seulement quand elle est désactivée', () => {
    const t = trip();
    const base = autoSignature(t, 'moto', 70, null);
    expect(autoSignature({ ...t, noRepeat: undefined }, 'moto', 70, null)).toBe(base);
    expect(autoSignature({ ...t, noRepeat: false }, 'moto', 70, null)).not.toBe(base);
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
    // Un tronçon par sous-étape : le tracé passe par chaque pause et par l'hôtel.
    expect(first.legs).toHaveLength(result.days[0].vias.length + 1);
    expect(first.stepNames).toEqual(['Belvédère', 'Café du Col']);
    const split = first.legs!.reduce((sum, leg) => sum + leg.split!.road + leg.split!.track + leg.split!.path, 0);
    expect(split).toBeCloseTo(first.stats.distanceM, -3);
    expect(first.profile).not.toBeNull();
    expect(first.activity).toBe('moto');
  });

  it('pose les pauses et la nuit comme repères reconnaissables', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const pois = dayPois(result.days[0], result);
    const proposed = result.waypoints.filter((w) => w.auto && w.poi).slice(0, 3);
    expect(pois.map((p) => p.id)).toEqual(proposed.map(waypointPoiId));
    expect(pois.map((p) => p.id.split('-')[0])).toEqual(['brk', 'brk', 'stay']);
    expect(pois[1]).toMatchObject({ kind: 'food', name: 'Café du Col' });
    expect(pois[1].note).toMatch(/^Arrêt ≈ \d+ min$/);
    expect(pois[2]).toMatchObject({ kind: 'lodging', name: 'Hôtel A', note: 'Nuit proposée' });
    expect(waypointNote({ note: 'Fermé le lundi', pauseMin: 20 })).toBe('Fermé le lundi · Arrêt ≈ 20 min');
    expect(waypointNote({})).toBeUndefined();
    expect(dayRouteName({ ...result.days[0], index: 2 })).toBe('Jour 3 · Bienne → Hôtel A');
  });

  it('un point d’intérêt devenu sous-étape est reposé à chaque calcul, les repères manuels sont gardés', async () => {
    const waypoints = [{ id: 'a', name: 'Bienne', lngLat: pt(0) }, { id: 'p', name: 'Cascade', lngLat: pt(40), poi: 'view' as const }, { id: 'b', name: 'Zermatt', lngLat: pt(300) }];
    const result = await computeAutoPlan(input(trip({ waypoints })), new AbortController().signal, noProgress);
    const pois = dayPois(result.days[0], result);
    expect(pois.find((p) => p.id === 'via-p')).toMatchObject({ kind: 'view', name: 'Cascade' });
    expect(dayPois(result.days[1], result).some((p) => p.id === 'via-p')).toBe(false);
    expect(result.days[0].vias[0]).toBe(1);

    const previous = await buildDayRoute(result, result.days[0], 'd0', undefined, 1000);
    expect(previous.pois?.some((p) => p.id === 'via-p')).toBe(true);
    expect(previous.stepNames?.[0]).toBe('Cascade');
    const edited = { ...previous, pois: [{ id: 'mine', kind: 'view' as const, name: 'Mon coin', lngLat: pt(10) }, ...(previous.pois ?? [])] };
    const again = await buildDayRoute(result, result.days[0], 'd0', edited, 2000);
    expect(again.pois?.filter((p) => p.id === 'via-p')).toHaveLength(1);
    expect(again.pois?.some((p) => p.id === 'mine')).toBe(true);
  });

  it('un nouveau calcul garde les repères posés à la main sur le parcours', async () => {
    const result = await computeAutoPlan(input(trip()), new AbortController().signal, noProgress);
    const previous = await buildDayRoute(result, result.days[0], 'd0', undefined, 1000);
    const edited = { ...previous, notes: 'Col fermé', pois: [{ id: 'mine', kind: 'view' as const, name: 'Mon coin', lngLat: pt(10) }, ...(previous.pois ?? [])] };
    const again = await buildDayRoute(result, result.days[0], 'd0', edited, 2000);
    expect(again.notes).toBe('Col fermé');
    expect(again.createdAt).toBe(1000);
    expect(again.pois?.map((p) => p.id)).toEqual(['mine', ...dayPois(result.days[0], result).map((p) => p.id)]);
  });
});
