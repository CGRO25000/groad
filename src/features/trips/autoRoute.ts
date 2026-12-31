import { capacityOf, rangeM, resourceOf, usableRangeM } from '@/features/autonomy/autonomy';
import { fetchElevations } from '@/features/elevation/terrarium';
import type { Vehicle } from '@/features/garage/garageStore';
import { POI_INFO, type PoiKind } from '@/features/poi/poi';
import { locateOnLine } from '@/features/poi/poiPosition';
import { searchInTiles, searchTilesFor } from '@/features/poi/poiTiles';
import { chooseStepM, densify } from '@/features/routes/geometry';
import { newId } from '@/features/routes/routesStore';
import type { Activity } from '@/features/routes/types';
import { fetchLeg, RoutingError } from '@/features/routing/brouter';
import { avoidKey, hasAvoid, type Avoid } from '@/features/routing/avoid';
import { profileSpec } from '@/features/routing/profiles';
import type { RoutedLeg } from '@/features/routing/types';
import { interpolateAlong, type LngLat } from '@/lib/geo';
import {
  buildTimeline,
  clockFromMinutes,
  joinLegs,
  lineBetween,
  minutesOfClock,
  nextCut,
  planBreakTargets,
  sliceLeg,
  suggestStartTime,
  timeAt,
  totalOf,
  type BreakKind,
  type BreakTarget,
  type CutTarget,
  type Joined,
} from './autoPlan';
import { dayOf } from './plan';
import { nogosFor, overlapRanges, repeatedM, RoadIndex } from './noRepeat';
import { planWaypoints } from './tripEdit';
import { DEFAULT_BREAK_MIN, DEFAULT_START_TIME, infoOf, LIMITS, noRepeatOf, type Trip, type TripWaypoint } from './types';

export class AutoPlanError extends Error {}

// Rayon de recherche des lieux autour du tracé, et longueur de tracé explorée de part et d'autre d'une pause ou d'une nuit.
const PLACE_RADIUS_M = 2500;
const BREAK_REACH_M = 6000;
const STAY_REACH_M = 12_000;
const MAX_PARALLEL = 4;

export interface PlacePick {
  id: string;
  name: string;
  poiKind: PoiKind;
  lngLat: LngLat;
  // Distance depuis le départ du voyage, le long du tracé, et écart au tracé.
  alongM: number;
  offM: number;
}

export interface StopPlan {
  kind: BreakKind;
  alongM: number;
  minutes: number;
  // Point du tracé, ou lieu trouvé à proximité.
  lngLat: LngLat;
  place: PlacePick | null;
  // Heure prévue (HH:MM).
  at: string;
}

export interface DayPlan {
  index: number;
  fromM: number;
  toM: number;
  distanceM: number;
  driveS: number;
  breakS: number;
  from: { name: string; lngLat: LngLat };
  to: { name: string; lngLat: LngLat };
  // Lieux saisis traversés pendant la journée (indices dans la liste des lieux).
  vias: number[];
  // Rang du lieu où la journée se termine, quand c'en est un (hors dernière journée).
  endIndex: number | null;
  stops: StopPlan[];
  // Hébergement de la nuit ; null le dernier jour ou quand rien n'a été trouvé.
  stay: PlacePick | null;
  // Heure de départ retenue, et celle conseillée quand elle diffère de l'heure prévue (coucher du soleil).
  startTime: string;
  suggestedStart: string | null;
  arrival: string;
  notes: string[];
  // Remarques sur les pauses et l'hébergement, reprises par le calcul suivant.
  planNotes: string[];
}

export interface AutoPlanResult {
  signature: string;
  // Empreinte du tracé : sous-étapes et fins de journée retenues.
  routeSignature: string;
  activity: Activity;
  terrain: number;
  avoid?: Avoid;
  waypoints: TripWaypoint[];
  joined: Joined;
  days: DayPlan[];
  totalM: number;
  totalS: number;
  // Faux quand les altitudes ou les lieux n'ont pas pu être chargés (hors connexion) : le calcul reste valable.
  elevation: boolean;
  places: boolean;
  // Tronçons qui reprennent une route déjà utilisée faute d'alternative (une phrase par tronçon).
  repeats: string[];
}

export interface AutoInput {
  trip: Trip;
  activity: Activity;
  terrain: number;
  // Péages et autoroutes évités ; déjà limité aux véhicules à moteur par l'appelant.
  avoid?: Avoid;
  vehicle: Vehicle | null;
  routerUrl: string;
  // « plan » : journées, pauses et hébergements sont recalculés ; « route » : seul le tracé suit les sous-étapes actuelles.
  mode?: 'plan' | 'route';
}

export interface AutoProgress {
  phase: 'routing' | 'elevation' | 'places';
  done: number;
  total: number;
}

// Tout ce qui, modifié, rend une proposition périmée. Les pauses et nuits proposées n'y entrent pas : les modifier ne relance pas un calcul complet.
export function autoSignature(trip: Trip, activity: Activity, terrain: number, vehicleId: string | null, avoid?: Avoid): string {
  return JSON.stringify([
    (trip.waypoints ?? []).filter((w) => !w.auto).map((w) => [w.lngLat[0], w.lngLat[1], w.overnight === true, w.poi ?? null]),
    activity,
    terrain,
    trip.maxHoursPerDay,
    trip.breakMin ?? DEFAULT_BREAK_MIN,
    trip.startTime ?? DEFAULT_START_TIME,
    trip.startDate ?? null,
    vehicleId,
    ...(hasAvoid(avoid) ? [avoidKey(avoid)] : []),
    ...(noRepeatOf(trip) ? [] : ['repeat']),
  ]);
}

// Positions des sous-étapes et fins de journée : elle change quand le tracé doit passer ailleurs ou que les journées se redécoupent.
export function routeSignature(waypoints: readonly TripWaypoint[]): string {
  return JSON.stringify(waypoints.map((w) => [w.lngLat[0], w.lngLat[1], w.overnight === true || w.endsDay === true]));
}

// Exécute des tâches avec au plus `limit` en parallèle ; la première erreur arrête les autres.
async function pool(count: number, limit: number, signal: AbortSignal, task: (index: number, signal: AbortSignal) => Promise<void>): Promise<void> {
  const inner = new AbortController();
  const stop = () => inner.abort();
  signal.addEventListener('abort', stop, { once: true });
  let next = 0;
  const worker = async () => {
    while (next < count && !inner.signal.aborted) await task(next++, inner.signal);
  };
  try {
    await Promise.all(Array.from({ length: Math.min(limit, count) }, () => worker().catch((error) => {
      inner.abort();
      throw error;
    })));
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

interface Located {
  id: string;
  kind: PoiKind;
  name: string;
  lngLat: LngLat;
  alongM: number;
  offM: number;
}

// Lieux d'un tronçon du tracé ; null quand les cartes sont injoignables (hors connexion, zone non téléchargée).
async function searchCorridor(joined: Joined, fromM: number, toM: number, kinds: PoiKind[], signal: AbortSignal): Promise<Located[] | null> {
  const a = Math.max(0, fromM);
  const b = Math.min(joined.totalM, toM);
  if (b - a < 1) return [];
  const line = densify(lineBetween(joined.coords, joined.cum, a, b), 1000).coords;
  try {
    const found = await searchInTiles(searchTilesFor(line, PLACE_RADIUS_M), new Set(kinds), signal);
    return locateOnLine(line, found)
      .filter((f) => f.offM <= PLACE_RADIUS_M)
      .map((f) => ({ id: f.id, kind: f.kind, name: f.name, lngLat: f.lngLat, alongM: a + f.alongM, offM: f.offM }));
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

const pick = (item: Located): PlacePick => ({
  id: item.id,
  name: item.name.trim() || POI_INFO[item.kind].label,
  poiKind: item.kind,
  lngLat: item.lngLat,
  alongM: item.alongM,
  offM: item.offM,
});

const best = <T>(items: T[], score: (item: T) => number): T | null => items.reduce<T | null>((acc, item) => (acc === null || score(item) < score(acc) ? item : acc), null);

// Hébergement proche d'une fin de journée : un hôtel de préférence, un camping à défaut.
async function chooseStay(joined: Joined, target: CutTarget, signal: AbortSignal): Promise<{ stay: PlacePick | null; ok: boolean }> {
  const from = Math.max(target.windowFromM, target.m - STAY_REACH_M);
  const to = Math.min(target.windowToM, target.m + STAY_REACH_M);
  const located = await searchCorridor(joined, from, to, ['lodging', 'camp'], signal);
  if (located === null) return { stay: null, ok: false };
  const found = best(located, (l) => Math.abs(l.alongM - target.m) + 4 * l.offM + (l.kind === 'camp' ? 15_000 : 0));
  return { stay: found ? pick(found) : null, ok: true };
}

// Lieu d'une pause : restaurant ou café pour le repas, point de vue, eau ou café pour les autres.
async function chooseBreak(joined: Joined, target: BreakTarget, signal: AbortSignal): Promise<{ place: PlacePick | null; ok: boolean }> {
  const order: PoiKind[] = target.kind === 'lunch' ? ['food'] : ['view', 'water', 'food'];
  const located = await searchCorridor(joined, target.m - BREAK_REACH_M, target.m + BREAK_REACH_M, order, signal);
  if (located === null) return { place: null, ok: false };
  const found = best(located, (l) => order.indexOf(l.kind) * 6000 + Math.abs(l.alongM - target.m) + 3 * l.offM);
  return { place: found ? pick(found) : null, ok: true };
}

// Distance couverte avec un plein, réserve déduite ; null sans consommation connue ou pour un véhicule sans moteur.
function fuelRangeM(vehicle: Vehicle | null, activity: Activity): number | null {
  const capacity = capacityOf(vehicle);
  if (!vehicle || !capacity || resourceOf(activity) !== 'fuel' || resourceOf(vehicle.activity) !== 'fuel') return null;
  const range = rangeM('fuel', capacity, null);
  return range ? usableRangeM(range) : null;
}

const pointName = (m: number): string => `Point de la route (km ${Math.round(m / 1000)})`;

// Un aller-retour vers un lieu (pause, hébergement, point d'intérêt) reprend forcément la même route : il n'est pas contourné.
const isPlace = (w: TripWaypoint): boolean => w.poi !== undefined || w.auto !== undefined;

// Sans repasser deux fois au même endroit : un tronçon qui reprend une route déjà utilisée est recalculé en la contournant ; sans alternative raisonnable, il est gardé tel quel et signalé.
async function avoidRepeats(legs: RoutedLeg[], waypoints: TripWaypoint[], spec: ReturnType<typeof profileSpec>, input: AutoInput, signal: AbortSignal): Promise<string[]> {
  const notes: string[] = [];
  const index = new RoadIndex();
  for (let i = 0; i < legs.length; i++) {
    let leg = legs[i];
    const ranges = isPlace(waypoints[i]) || isPlace(waypoints[i + 1]) ? [] : overlapRanges(leg.coords, index);
    if (ranges.length > 0) {
      const before = repeatedM(ranges);
      let better: RoutedLeg | null = null;
      try {
        const alt = await fetchLeg(waypoints[i].lngLat, waypoints[i + 1].lngLat, spec, input.routerUrl, signal, input.activity, { nogos: nogosFor(leg.coords, ranges) });
        if (repeatedM(overlapRanges(alt.coords, index)) < before / 2 && alt.distanceM <= leg.distanceM * 2 + 10_000) better = alt;
      } catch (error) {
        if (signal.aborted) throw error;
      }
      if (better) legs[i] = leg = better;
      else notes.push(`${waypoints[i].name} → ${waypoints[i + 1].name} : passage en double sur ≈ ${Math.max(1, Math.round(before / 1000))} km, sans autre route possible.`);
    }
    index.add(leg.coords);
  }
  return notes;
}

const STOP_NAME = { lunch: 'Pause déjeuner', rest: 'Pause', fuel: 'Ravitaillement' } as const;

interface Seed {
  // Tracé du premier calcul, et distance (m) sur ce tracé des lieux qui s'y trouvent : leurs tronçons en sont découpés, sans nouvelle requête.
  joined: Joined;
  onRoute: Map<string, number>;
  repeats: string[];
  places: boolean;
  planNotes: string[][];
}

interface PlanOptions {
  // Vrai : le calcul cherche aussi les pauses, ravitaillements et hébergements. Faux : les journées se terminent aux lieux marqués (nuit imposée ou fin de journée) et les pauses sont celles de la liste.
  proposals: boolean;
  seed?: Seed;
}

function sliceSeed(seed: Seed, a: TripWaypoint, b: TripWaypoint): RoutedLeg | null {
  const from = seed.onRoute.get(a.id);
  const to = seed.onRoute.get(b.id);
  if (from === undefined || to === undefined || to <= from) return null;
  const host = seed.joined.legs.find((l) => from >= l.startM - 1 && to <= l.endM + 1);
  return host ? sliceLeg(host.leg, from - host.startM, to - host.startM) : null;
}

async function planOnce(input: AutoInput, options: PlanOptions, signal: AbortSignal, onProgress: (progress: AutoProgress) => void): Promise<AutoPlanResult> {
  const { trip, activity, terrain, vehicle, avoid } = input;
  const { proposals, seed } = options;
  const waypoints = trip.waypoints ?? [];
  if (waypoints.length < 2) throw new AutoPlanError('Ajoutez au moins un départ et une arrivée.');
  const points = waypoints.map((w) => w.lngLat);

  // 1. Itinéraire entre chaque paire de lieux.
  const spec = profileSpec(activity, terrain, 'medium', avoid);
  const legs: RoutedLeg[] = new Array(points.length - 1);
  let routed = 0;
  onProgress({ phase: 'routing', done: 0, total: legs.length });
  await pool(legs.length, MAX_PARALLEL, signal, async (i, inner) => {
    const sliced = seed ? sliceSeed(seed, waypoints[i], waypoints[i + 1]) : null;
    if (sliced) {
      legs[i] = sliced;
    } else {
      try {
        legs[i] = await fetchLeg(points[i], points[i + 1], spec, input.routerUrl, inner, activity);
      } catch (error) {
        if (inner.aborted) throw error;
        throw new AutoPlanError(`${waypoints[i].name} → ${waypoints[i + 1].name} : ${error instanceof RoutingError ? error.message : "itinéraire impossible."}`);
      }
    }
    onProgress({ phase: 'routing', done: ++routed, total: legs.length });
  });
  const repeats = !seed && noRepeatOf(trip) ? await avoidRepeats(legs, waypoints, spec, input, signal) : [];
  const joined = joinLegs(points, legs);
  if (joined.totalM < 100) throw new AutoPlanError('Les lieux sont trop proches : il n’y a pas de trajet à planifier.');

  // 2. Altitudes : elles allongent le temps de montée à vélo et à pied.
  onProgress({ phase: 'elevation', done: 0, total: 1 });
  const dense = densify(joined.coords, chooseStepM(joined.totalM));
  let ele: number[] | null = null;
  try {
    ele = await fetchElevations(dense.coords, signal);
  } catch (error) {
    if (signal.aborted) throw error;
  }
  const timeline = buildTimeline(dense.dist, ele, activity);
  const total = totalOf(timeline);

  // 3. Fins de journée. Avec propositions : une à une, un hébergement proche de la coupure idéale la déplace. Sans : aux lieux marqués seulement, pour que les détours ne changent pas le nombre de journées.
  const limitS = trip.maxHoursPerDay * 3600;
  const overnight = waypoints.map((w) => w.overnight === true || (!proposals && w.endsDay === true));
  const expected = Math.max(1, Math.ceil(total.s / limitS));
  let places = seed ? seed.places : true;
  const bounds: { fromM: number; toM: number; stay: PlacePick | null }[] = [];
  let from = 0;
  if (proposals) {
    for (let guard = 0; guard < LIMITS.stages; guard++) {
      const cut = nextCut(timeline, from, joined.waypointM, overnight, limitS);
      if (!cut) {
        bounds.push({ fromM: from, toM: total.m, stay: null });
        break;
      }
      onProgress({ phase: 'places', done: bounds.length, total: expected });
      const atWaypoint = cut.waypoint !== null;
      const target = atWaypoint ? { ...cut, windowFromM: cut.m - 3000, windowToM: cut.m + 3000 } : cut;
      const { stay, ok } = await chooseStay(joined, target, signal);
      if (!ok) places = false;
      const m = !atWaypoint && stay ? Math.min(Math.max(stay.alongM, cut.windowFromM), cut.windowToM) : cut.m;
      bounds.push({ fromM: from, toM: m, stay });
      from = m;
    }
  } else {
    waypoints.forEach((_, i) => {
      const m = joined.waypointM[i];
      if (i > 0 && i < waypoints.length - 1 && overnight[i] && m > from + 100 && m < total.m - 100) {
        bounds.push({ fromM: from, toM: m, stay: null });
        from = m;
      }
    });
    bounds.push({ fromM: from, toM: total.m, stay: null });
  }

  // 4. Pauses, ravitaillements et heures de chaque journée.
  const baseStart = trip.startTime ?? DEFAULT_START_TIME;
  const breakMin = trip.breakMin ?? DEFAULT_BREAK_MIN;
  const usableFuel = proposals ? fuelRangeM(vehicle, activity) : null;
  const days: DayPlan[] = [];
  let calendarOffset = 0;
  for (let index = 0; index < bounds.length; index++) {
    const { fromM, toM, stay } = bounds[index];
    onProgress({ phase: 'places', done: index, total: bounds.length });
    const planNotes: string[] = [];
    const sunNotes: string[] = [];
    const driveS = timeAt(timeline, toM) - timeAt(timeline, fromM);
    // Sous-étapes de la journée, hors début et fin.
    const inside = waypoints.flatMap((w, i) => (i > 0 && i < waypoints.length - 1 && joined.waypointM[i] > fromM + 0.5 && joined.waypointM[i] < toM - 0.5 ? [w] : []));

    const stops: StopPlan[] = [];
    if (proposals) {
      // Les lieux de pause d'une journée se cherchent ensemble : leurs zones sont indépendantes.
      let targets = planBreakTargets(timeline, fromM, toM, breakMin, minutesOfClock(baseStart));
      // Un lieu où manger déjà prévu dans la journée tient lieu de repas.
      if (inside.some((w) => w.poi === 'food')) targets = targets.filter((t) => t.kind !== 'lunch');
      const chosen = await Promise.all(targets.map((target) => chooseBreak(joined, target, signal)));
      targets.forEach((target, i) => {
        const { place, ok } = chosen[i];
        if (!ok) places = false;
        const alongM = place ? Math.min(Math.max(place.alongM, fromM), toM) : target.m;
        stops.push({ kind: target.kind, alongM, minutes: target.minutes, lngLat: place?.lngLat ?? interpolateAlong(joined.coords, joined.cum, target.m), place, at: '' });
      });

      if (usableFuel && toM - fromM > usableFuel) {
        let cur = fromM;
        while (toM - cur > usableFuel) {
          const located = await searchCorridor(joined, cur + usableFuel * 0.5, Math.min(toM, cur + usableFuel), ['fuel'], signal);
          if (located === null) {
            places = false;
            break;
          }
          const farthest = best(located.filter((f) => f.alongM - cur + f.offM <= usableFuel), (f) => -f.alongM);
          if (!farthest) {
            planNotes.push(`Aucune station-service trouvée entre le km ${Math.round((cur + usableFuel * 0.5) / 1000)} et le km ${Math.round((cur + usableFuel) / 1000)} du trajet : prévoyez du carburant.`);
            break;
          }
          const place = pick(farthest);
          // Une pause proche devient le ravitaillement plutôt que d'en ajouter une.
          const near = stops.findIndex((s) => s.kind === 'rest' && Math.abs(s.alongM - place.alongM) <= 8000);
          const fuel: StopPlan = { kind: 'fuel', alongM: place.alongM, minutes: Math.max(10, near >= 0 ? stops[near].minutes : 0), lngLat: place.lngLat, place, at: '' };
          if (near >= 0) stops[near] = fuel;
          else stops.push(fuel);
          cur = place.alongM;
        }
        stops.sort((a, b) => a.alongM - b.alongM);
      }
    }

    // Les arrêts déjà prévus dans la liste (pauses proposées, points d'intérêt avec une durée) comptent dans la journée.
    const listedS = inside.reduce((sum, w) => sum + (w.pauseMin ?? 0) * 60, 0);
    const breakS = stops.reduce((sum, s) => sum + s.minutes * 60, 0) + listedS;
    const date = dayOf(trip.startDate, calendarOffset);
    const startPoint = interpolateAlong(joined.coords, joined.cum, fromM);
    const endPoint = interpolateAlong(joined.coords, joined.cum, toM);
    const suggestion = suggestStartTime({ date, startTime: baseStart, from: startPoint, to: endPoint, driveS, breakS });
    if (suggestion.warning) sunNotes.push(suggestion.warning);
    const startTime = suggestion.time ?? baseStart;
    const startMin = minutesOfClock(startTime);
    let waited = 0;
    for (const stop of stops) {
      stop.at = clockFromMinutes(startMin + (timeAt(timeline, stop.alongM) - timeAt(timeline, fromM) + waited) / 60);
      waited += stop.minutes * 60;
    }

    const last = index === bounds.length - 1;
    const waypointAtEnd = joined.waypointM.findIndex((m) => Math.abs(m - toM) < 150);
    const endIndex = !last && waypointAtEnd > 0 && waypointAtEnd < waypoints.length - 1 ? waypointAtEnd : null;
    const fromRef = index === 0 ? { name: waypoints[0].name, lngLat: waypoints[0].lngLat } : { name: days[index - 1].to.name, lngLat: startPoint };
    const toRef = last
      ? { name: waypoints[waypoints.length - 1].name, lngLat: waypoints[waypoints.length - 1].lngLat }
      : { name: waypointAtEnd >= 0 ? waypoints[waypointAtEnd].name : (stay?.name ?? pointName(toM)), lngLat: endPoint };
    if (proposals && !last && !stay && places) planNotes.push(`Aucun hébergement trouvé près de ${toRef.name} : cherchez-en un avant d'arriver.`);

    const endWaypoint = endIndex === null ? null : waypoints[endIndex];
    const lodging = endWaypoint && (endWaypoint.poi === 'lodging' || endWaypoint.poi === 'camp') ? endWaypoint : null;
    const stayOut: PlacePick | null = proposals ? stay : lodging && lodging.poi ? { id: lodging.id, name: lodging.name, poiKind: lodging.poi, lngLat: lodging.lngLat, alongM: toM, offM: 0 } : null;
    const vias = waypoints.flatMap((_, i) => (i > 0 && i < waypoints.length - 1 && joined.waypointM[i] > fromM + 150 && joined.waypointM[i] < toM - 150 ? [i] : []));
    const arrival = clockFromMinutes(startMin + (driveS + breakS) / 60);
    const carried = seed ? (seed.planNotes[index] ?? []) : planNotes;
    days.push({
      index,
      fromM,
      toM,
      distanceM: toM - fromM,
      driveS,
      breakS,
      from: fromRef,
      to: toRef,
      vias,
      endIndex,
      stops,
      stay: stayOut,
      startTime,
      suggestedStart: suggestion.time,
      arrival,
      notes: [...carried, ...sunNotes],
      planNotes: carried,
    });
    calendarOffset += 1 + (infoOf(trip, trip.autoRouteIds?.[index] ?? '').restAfter ?? 0);
  }

  return {
    signature: autoSignature(trip, activity, terrain, vehicle?.id ?? null, avoid),
    routeSignature: routeSignature(waypoints),
    activity,
    terrain,
    avoid: hasAvoid(avoid) ? avoid : undefined,
    waypoints,
    joined,
    days,
    totalM: total.m,
    totalS: total.s,
    elevation: ele !== null,
    places,
    repeats: seed ? seed.repeats : repeats,
  };
}

interface Merged {
  waypoints: TripWaypoint[];
  onRoute: Map<string, number>;
}

// Pauses, hébergements et fins de journée du premier calcul, insérés dans la liste des lieux pour que le trajet y passe. `onRouteOnly` : points du tracé, sans détour vers un lieu.
function withProposals(user: TripWaypoint[], first: AutoPlanResult, onRouteOnly: boolean): Merged | null {
  const { joined, days } = first;
  const last = user.length - 1;
  const onRoute = new Map<string, number>(user.map((w, i) => [w.id, joined.waypointM[i]]));
  const out: TripWaypoint[] = [user[0]];
  let changed = false;

  days.forEach((day, d) => {
    const items: { w: TripWaypoint; m: number }[] = [];
    user.forEach((w, i) => {
      const m = joined.waypointM[i];
      if (i > 0 && i < last && i !== day.endIndex && m > day.fromM + 0.5 && m <= day.toM + 0.5) items.push({ w, m });
    });
    day.stops.forEach((s) => {
      const place = onRouteOnly ? null : s.place;
      const lngLat = place ? place.lngLat : interpolateAlong(joined.coords, joined.cum, s.alongM);
      const w: TripWaypoint = {
        id: newId(),
        name: s.place?.name ?? STOP_NAME[s.kind],
        lngLat,
        poi: s.place?.poiKind ?? (s.kind === 'fuel' ? 'fuel' : s.kind === 'lunch' ? 'food' : 'other'),
        pauseMin: s.minutes,
        auto: 'stop',
      };
      if (!place) onRoute.set(w.id, s.alongM);
      items.push({ w, m: s.alongM });
      changed = true;
    });
    items.sort((a, b) => a.m - b.m);
    out.push(...items.map((item) => item.w));

    if (d === days.length - 1) {
      out.push(user[last]);
    } else if (day.endIndex !== null) {
      out.push({ ...user[day.endIndex], endsDay: true });
      changed = true;
    } else {
      const place = onRouteOnly ? null : day.stay;
      const w: TripWaypoint = {
        id: newId(),
        name: day.stay?.name ?? day.to.name,
        lngLat: place ? place.lngLat : day.to.lngLat,
        ...(day.stay ? { poi: day.stay.poiKind, note: 'Nuit proposée' } : {}),
        auto: day.stay ? 'stay' : 'cut',
        endsDay: true,
      };
      if (!place) onRoute.set(w.id, day.toM);
      out.push(w);
      changed = true;
    }
  });
  return changed ? { waypoints: out, onRoute } : null;
}

// Itinéraire automatique : calcule le trajet entre les lieux saisis, découpe les journées, propose pauses, hébergements et heures de départ.
// Ces propositions deviennent des sous-étapes du voyage : le trajet y passe, et on peut les modifier.
export async function computeAutoPlan(input: AutoInput, signal: AbortSignal, onProgress: (progress: AutoProgress) => void): Promise<AutoPlanResult> {
  if (input.mode === 'route') return planOnce(input, { proposals: false }, signal, onProgress);

  const user = planWaypoints(input.trip);
  if (user.length < 2) throw new AutoPlanError('Ajoutez au moins un départ et une arrivée.');
  const first = await planOnce({ ...input, trip: { ...input.trip, waypoints: user } }, { proposals: true }, signal, onProgress);
  const attempt = async (merged: Merged) =>
    planOnce(
      { ...input, trip: { ...input.trip, waypoints: merged.waypoints } },
      { proposals: false, seed: { joined: first.joined, onRoute: merged.onRoute, repeats: first.repeats, places: first.places, planNotes: first.days.map((day) => day.planNotes) } },
      signal,
      onProgress,
    );

  const merged = withProposals(user, first, false);
  if (!merged) return first;
  try {
    return await attempt(merged);
  } catch (error) {
    if (signal.aborted) throw error;
    // Un lieu inaccessible par la route : les pauses et nuits restent sur le tracé.
    const fallback = withProposals(user, first, true);
    return fallback ? attempt(fallback) : first;
  }
}
