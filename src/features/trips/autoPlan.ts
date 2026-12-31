import { sunTimes } from '@/features/weather/sun';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { smooth } from '@/features/routes/stats';
import { addToSplit, emptySplit, SURFACE_ORDER } from '@/features/routing/surfaces';
import type { RoutedLeg, SurfaceRun } from '@/features/routing/types';
import type { Activity } from '@/features/routes/types';
import { cumulativeM, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';
import { atTime, breakSeconds } from './plan';

// Calcul pur de l'itinéraire automatique d'un voyage : tracé continu, temps de conduite, jours, pauses et heure de départ.
// Les appels réseau (itinéraire, altitudes, lieux) sont dans autoRoute.ts.

const SUNSET_MARGIN_MS = 30 * 60_000;
// Part de la conduite maximale en dessous de laquelle on ne coupe pas une journée.
const MIN_DAY_RATIO = 0.5;
// Un lieu saisi à moins de cet écart (part de la conduite maximale) de la coupure idéale devient la fin de journée.
const SNAP_RATIO = 0.15;

// ───────── Tracé continu ─────────

// Le moteur accroche le tracé à la voie la plus proche : on le relie aux lieux exacts saisis.
export function connectLeg(from: LngLat, leg: RoutedLeg, to: LngLat): RoutedLeg {
  const coords = leg.coords.length >= 2 ? leg.coords.slice() : [from, to];
  const prefixM = haversineM(from, coords[0]);
  if (prefixM > 0.5) coords.unshift(from);
  if (haversineM(to, coords[coords.length - 1]) > 0.5) coords.push(to);
  return { ...leg, coords, maneuvers: leg.maneuvers?.map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + (prefixM > 0.5 ? prefixM : 0) })) };
}

export interface JoinedLeg {
  leg: RoutedLeg;
  startM: number;
  endM: number;
}

export interface Joined {
  coords: LngLat[];
  cum: number[];
  totalM: number;
  // Distance (m) de chaque lieu saisi le long du tracé.
  waypointM: number[];
  legs: JoinedLeg[];
}

// Un tronçon calculé par paire de lieux consécutifs, mis bout à bout.
export function joinLegs(points: LngLat[], legs: RoutedLeg[]): Joined {
  const connected = legs.map((leg, i) => connectLeg(points[i], leg, points[i + 1]));
  const coords: LngLat[] = [];
  const ranges: [number, number][] = [];
  for (const leg of connected) {
    const start = coords.length === 0 ? 0 : coords.length - 1;
    coords.push(...leg.coords.slice(coords.length === 0 ? 0 : 1));
    ranges.push([start, coords.length - 1]);
  }
  const cum = cumulativeM(coords);
  const joinedLegs = connected.map((leg, i) => ({ leg, startM: cum[ranges[i][0]], endM: cum[ranges[i][1]] }));
  return { coords, cum, totalM: cum[cum.length - 1] ?? 0, waypointM: [0, ...joinedLegs.map((l) => l.endM)], legs: joinedLegs };
}

// Sommets d'une ligne entre deux distances, extrémités comprises.
export function lineBetween(coords: LngLat[], cum: number[], fromM: number, toM: number): LngLat[] {
  const out: LngLat[] = [interpolateAlong(coords, cum, fromM)];
  for (let i = 0; i < coords.length; i++) if (cum[i] > fromM + 0.5 && cum[i] < toM - 0.5) out.push(coords[i]);
  out.push(interpolateAlong(coords, cum, toM));
  return out;
}

const sum3 = (split: { road: number; track: number; path: number }): number => split.road + split.track + split.path;

// Morceau d'un tronçon entre deux distances (mesurées sur le tracé) : géométrie, types de voie et passages notables.
export function sliceLeg(leg: RoutedLeg, fromM: number, toM: number): RoutedLeg {
  const cum = cumulativeM(leg.coords);
  const total = cum[cum.length - 1] ?? 0;
  const a = Math.min(Math.max(fromM, 0), total);
  const b = Math.min(Math.max(toM, a), total);
  const coords = lineBetween(leg.coords, cum, a, b);

  const split = emptySplit();
  const surface: SurfaceRun[] = [];
  const engineM = leg.distanceM > 0 ? leg.distanceM : total;
  const scale = engineM > 0 ? total / engineM : 1;
  if (leg.surface.length > 0) {
    leg.surface.forEach(([startM, kind], i) => {
      const lo = Math.max(startM * scale, a);
      const hi = Math.min((i + 1 < leg.surface.length ? leg.surface[i + 1][0] : engineM) * scale, b);
      if (hi - lo <= 0) return;
      addToSplit(split, kind, hi - lo);
      if (surface.length === 0 || surface[surface.length - 1][1] !== kind) surface.push([lo - a, kind]);
    });
  } else if (total > 0) {
    for (const kind of SURFACE_ORDER) {
      const meters = leg.split[kind];
      if (meters !== undefined) addToSplit(split, kind, (meters * (b - a)) / total);
    }
  }

  // Les distances des passages suivent la convention d'absoluteEvents : mesures du moteur, ramenées à la longueur réelle du tronçon.
  const legRaw = sum3(leg.split);
  const toGeo = legRaw > 0 ? total / legRaw : 1;
  const sliceRaw = sum3(split);
  const toRaw = sliceRaw > 0 && b - a > 0 ? sliceRaw / (b - a) : 1;
  const events = (leg.events ?? []).flatMap((e) => {
    const at = e.distanceM * toGeo;
    return at >= a && at <= b ? [{ ...e, distanceM: (at - a) * toRaw, lengthM: e.lengthM * toGeo * toRaw }] : [];
  });
  const maneuvers = leg.maneuvers?.filter((maneuver) => maneuver.distanceM >= a && maneuver.distanceM < b)
    .map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM - a }));
  return { coords, distanceM: b - a, split, surface, ...(events.length > 0 ? { events } : {}), ...(maneuvers ? { maneuvers } : {}) };
}

// ───────── Temps de conduite ─────────

export interface Timeline {
  // Distance cumulée (m) et temps de conduite cumulé (s) à chaque échantillon.
  dist: number[];
  timeS: number[];
}

// Cumul de montée aux mêmes seuils que les statistiques d'un parcours : le bruit du modèle de terrain ne compte pas.
function cumulativeAscent(ele: number[]): number[] {
  const s = smooth(ele);
  const out = [0];
  let ref = s[0];
  let ascent = 0;
  for (let i = 1; i < s.length; i++) {
    const d = s[i] - ref;
    if (d >= 3) {
      ascent += d;
      ref = s[i];
    } else if (d <= -3) {
      ref = s[i];
    }
    out.push(ascent);
  }
  return out;
}

// Durée de conduite le long du tracé : allure du véhicule, plus le temps de montée à vélo et à pied (comme pour un parcours enregistré).
export function buildTimeline(dist: number[], ele: number[] | null, activity: Activity): Timeline {
  const { speedKmh, climbMh } = ACTIVITY_INFO[activity];
  const ascent = ele && ele.length === dist.length ? cumulativeAscent(ele) : dist.map(() => 0);
  return { dist, timeS: dist.map((d, i) => (d / 1000 / speedKmh) * 3600 + (climbMh ? (ascent[i] / climbMh) * 3600 : 0)) };
}

function interpolate(xs: number[], ys: number[], x: number): number {
  if (xs.length === 0) return 0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0;
  let hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = xs[hi] - xs[lo];
  return span > 0 ? ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / span : ys[lo];
}

export const timeAt = (tl: Timeline, distanceM: number): number => interpolate(tl.dist, tl.timeS, distanceM);
export const distAt = (tl: Timeline, timeS: number): number => interpolate(tl.timeS, tl.dist, timeS);
export const totalOf = (tl: Timeline): { m: number; s: number } => ({ m: tl.dist[tl.dist.length - 1] ?? 0, s: tl.timeS[tl.timeS.length - 1] ?? 0 });

// ───────── Journées ─────────

export interface CutTarget {
  // Fin de la journée, en mètres le long du tracé.
  m: number;
  // Lieu saisi où la journée se termine (nuit imposée ou lieu proche de la coupure idéale), sinon null.
  waypoint: number | null;
  forced: boolean;
  // Zone où chercher un hébergement quand la coupure tombe entre deux lieux.
  windowFromM: number;
  windowToM: number;
}

// Fin de la journée qui commence à fromM : nuit imposée, lieu saisi proche de la coupure idéale, ou point de la route.
// Les journées sont équilibrées : 13 h de route pour 6 h par jour donnent trois journées de 4 h 20, pas 6 + 6 + 1.
export function nextCut(tl: Timeline, fromM: number, waypointM: number[], overnight: boolean[], limitS: number): CutTarget | null {
  const { m: totalM } = totalOf(tl);
  const last = waypointM.length - 1;
  const forced = overnight.findIndex((on, i) => on && i > 0 && i < last && waypointM[i] > fromM + 100);
  const stopM = forced >= 0 ? waypointM[forced] : totalM;
  const t0 = timeAt(tl, fromM);
  const remaining = timeAt(tl, stopM) - t0;

  if (remaining <= limitS * 1.001) return forced >= 0 ? { m: stopM, waypoint: forced, forced: true, windowFromM: stopM, windowToM: stopM } : null;

  const days = Math.ceil(remaining / limitS - 1e-9);
  const target = remaining / days;
  const lower = Math.max(limitS * MIN_DAY_RATIO, remaining - (days - 1) * limitS);

  let best: { index: number; gap: number } | null = null;
  for (let i = 1; i < last; i++) {
    if (waypointM[i] <= fromM + 100 || waypointM[i] >= stopM - 100) continue;
    const duration = timeAt(tl, waypointM[i]) - t0;
    if (duration < lower || duration > limitS) continue;
    const gap = Math.abs(duration - target);
    if (gap <= limitS * SNAP_RATIO && (best === null || gap < best.gap)) best = { index: i, gap };
  }
  if (best) return { m: waypointM[best.index], waypoint: best.index, forced: false, windowFromM: waypointM[best.index], windowToM: waypointM[best.index] };
  return { m: distAt(tl, t0 + target), waypoint: null, forced: false, windowFromM: distAt(tl, t0 + lower), windowToM: distAt(tl, t0 + limitS) };
}

// ───────── Pauses ─────────

export type BreakKind = 'lunch' | 'rest' | 'fuel';

export interface BreakTarget {
  m: number;
  kind: Exclude<BreakKind, 'fuel'>;
  minutes: number;
}

// Même règle que le plan du voyage : les petites journées n'ont pas d'heure de repas.
export const totalBreakMin = (driveS: number, breakMin: number): number => Math.round(breakSeconds(driveS, breakMin) / 60 / 5) * 5;

const LUNCH_MIN = 12 * 60 + 30;
const round5 = (n: number): number => Math.round(n / 5) * 5;

// Pauses d'une journée, réparties le long de la conduite : le repas tombe au plus près de midi et demi.
export function planBreakTargets(tl: Timeline, fromM: number, toM: number, breakMin: number, startMin: number | null): BreakTarget[] {
  const t0 = timeAt(tl, fromM);
  const drive = timeAt(tl, toM) - t0;
  const total = totalBreakMin(drive, breakMin);
  if (total <= 0 || drive < 5400) return [];

  const fractions = drive < 16_200 ? [0.5] : drive < 28_800 ? [0.4, 0.75] : [0.3, 0.55, 0.8];
  let lunch = Math.floor((fractions.length - 1) / 2);
  if (startMin !== null && fractions.length > 1) {
    const gap = (f: number) => Math.abs(startMin + (f * drive) / 60 - LUNCH_MIN);
    lunch = fractions.reduce((best, f, i) => (gap(f) < gap(fractions[best]) ? i : best), 0);
  }

  const lunchMin = fractions.length === 1 ? (drive >= 9000 ? total : Math.min(total, 30)) : Math.max(10, Math.min(Math.max(round5(total * 0.6), 15), total - 10 * (fractions.length - 1)));
  const restMin = fractions.length === 1 ? 0 : Math.max(10, round5((total - lunchMin) / (fractions.length - 1)));
  return fractions.map((f, i) => {
    const isLunch = i === lunch && (fractions.length > 1 || drive >= 9000);
    return { m: distAt(tl, t0 + f * drive), kind: isLunch ? 'lunch' : 'rest', minutes: isLunch ? lunchMin : fractions.length === 1 ? lunchMin : restMin };
  });
}

// ───────── Début de journée ─────────

const clockOf = (date: Date): string => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

interface StartInput {
  date: Date | null;
  // Heure de départ prévue (HH:MM).
  startTime: string;
  from: LngLat;
  to: LngLat;
  driveS: number;
  breakS: number;
}

// Départ conseillé : on arrive au plus tard une demi-heure avant le coucher du soleil, sans partir avant le lever. Null quand l'heure prévue convient.
export function suggestStartTime({ date, startTime, from, to, driveS, breakS }: StartInput): { time: string | null; warning: string | null } {
  const none = { time: null, warning: null };
  if (!date) return none;
  const departure = atTime(date, startTime).getTime();
  const duration = (driveS + breakS) * 1000;
  const arrival = departure + duration;
  const evening = sunTimes(arrival, to[1], to[0]);
  if (evening.sunset === null) return none;
  const latest = evening.sunset - SUNSET_MARGIN_MS;
  if (arrival <= latest) return none;

  let start = latest - duration;
  let warning: string | null = null;
  const morning = sunTimes(departure, from[1], from[0]);
  if (morning.sunrise !== null && start < morning.sunrise) {
    start = Math.ceil(morning.sunrise / 300_000) * 300_000;
    warning = 'Même parti au lever du soleil, vous arriveriez de nuit : allégez la journée ou ajoutez une nuit.';
  } else {
    start = Math.floor(start / 300_000) * 300_000;
  }
  const time = clockOf(new Date(start));
  return { time: time === startTime ? null : time, warning };
}

// Heure (minutes depuis minuit) d'un horaire HH:MM.
export function minutesOfClock(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export const clockFromMinutes = (minutes: number): string => {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};

// Les repères posés par l'itinéraire automatique se reconnaissent à leur identifiant.
export const BREAK_ID = 'brk';
export const STAY_ID = 'stay';
// Point d'intérêt devenu sous-étape du voyage : le calcul le repose à chaque fois d'après la liste des lieux.
export const VIA_ID = 'via';
export const isAutoStop = (poiId: string): boolean => poiId.startsWith(`${BREAK_ID}-`) || poiId.startsWith(`${STAY_ID}-`);
export const isViaPoi = (poiId: string): boolean => poiId.startsWith(`${VIA_ID}-`);

// Identifiant du repère d'une sous-étape : une pause ou une nuit proposées gardent leur préfixe (hors des points d'intérêt) tant qu'on ne les a pas modifiées.
export const waypointPoiId = (w: { id: string; auto?: 'stop' | 'stay' | 'cut'; kept?: boolean }): string =>
  `${w.auto && !w.kept ? (w.auto === 'stay' ? STAY_ID : BREAK_ID) : VIA_ID}-${w.id}`;

// Durée d'une pause relue dans la note d'un repère (« Déjeuner ≈ 60 min »).
export function breakMinutesOf(note: string | undefined): number {
  const match = note ? /≈ (\d+) min/.exec(note) : null;
  return match ? Number(match[1]) : 0;
}
