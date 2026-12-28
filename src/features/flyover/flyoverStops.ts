import { KIND_INFO, type Level, type TraceEvent } from '@/features/analysis/types';
import { MARK_INFO, MARK_NEAR_M, type Mark } from '@/features/marks/marks';
import type { Instruction, TurnKind } from '@/features/navigation/types';
import { POI_INFO, type Poi, type PoiKind } from '@/features/poi/poi';
import { locateOnLine } from '@/features/poi/poiPosition';
import { eleAtDistance, type Series } from '@/features/routes/profileSeries';
import { slopeBandIndex, slopeColor, slopeRuns, slopeSeries, SLOPE_BANDS } from '@/features/routes/slope';
import type { SurfaceKind, SurfaceRun } from '@/features/routing/types';
import type { LngLat } from '@/lib/geo';
import type { FlyPath } from './flyoverMath';
import { PLACE_INSIDE_M, PLACE_LABEL, type PlaceClass, type PlaceStop } from './places';

// place : localité traversée · turn : direction à prendre · step : étape ou arrivée · alert : passage difficile ou réglementé · poi : point d'intérêt ou repère
export type StopKind = 'place' | 'turn' | 'step' | 'alert' | 'poi';

export interface Stop {
  id: string;
  kind: StopKind;
  // Distance depuis le départ, le long du tracé.
  distanceM: number;
  lngLat: LngLat;
  label: string;
  detail?: string;
  level?: Level;
  // Longueur d'un passage (0 pour un point).
  lengthM?: number;
  glyph?: string;
  color?: string;
  turn?: TurnKind;
  placeClass?: PlaceClass;
  poiKind?: PoiKind;
  // Place du passage dans la liste affichée sur la carte.
  eventIndex?: number;
}

// Un passage plus éloigné du tracé que cela n'est pas sur le chemin suivi.
const EVENT_MAX_OFF_M = 60;
const POI_MAX_OFF_M = 2000;
// Un jalon déjà dépassé de si peu est encore « en cours ».
const PASSED_M = 30;
const ALERT_AHEAD_M = 5000;
const POI_AHEAD_M = 3000;

const KIND_ORDER: Record<StopKind, number> = { place: 0, turn: 1, step: 1, alert: 2, poi: 3 };

// Repères posés en roulant qui signalent un danger plutôt qu'un lieu agréable.
const WARNING_MARKS = new Set(['danger', 'passage', 'gate']);

export interface StopInput {
  path: FlyPath;
  instructions: Instruction[];
  events: TraceEvent[];
  pois: Poi[];
  marks: Mark[];
}

export function sortStops(stops: Stop[]): Stop[] {
  return stops.sort((a, b) => a.distanceM - b.distanceM || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

// Les localités traversées, en jalons.
export function placeToStops(places: PlaceStop[]): Stop[] {
  return places.map((place, i): Stop => ({ id: `place-${i}`, kind: 'place', distanceM: place.alongM, lngLat: place.lngLat, label: place.name, detail: PLACE_LABEL[place.cls], placeClass: place.cls }));
}

// Plus long tronçon sans station-service (m), départ et arrivée compris ; null sans station.
export function fuelGapM(stops: Stop[], totalM: number): number | null {
  const fuel = stops.filter((s) => s.poiKind === 'fuel').map((s) => s.distanceM);
  if (fuel.length === 0) return null;
  const points = [0, ...fuel, totalM];
  let gap = 0;
  for (let i = 1; i < points.length; i++) gap = Math.max(gap, points[i] - points[i - 1]);
  return gap;
}

// Les jalons du trajet hors localités (lues sur le réseau, donc plus tard) : directions, passages à surveiller, points d'intérêt. `events` : les passages retenus, dans l'ordre de leur `eventIndex`.
export function buildStops({ path, instructions, events, pois, marks }: StopInput): { stops: Stop[]; events: TraceEvent[] } {
  const stops: Stop[] = [];

  for (const instruction of instructions) {
    if (instruction.kind === 'turn') {
      stops.push({ id: `turn-${instruction.id}`, kind: 'turn', distanceM: instruction.distanceM, lngLat: instruction.lngLat, label: instruction.text, turn: instruction.turn });
    } else if (instruction.kind === 'via' || instruction.kind === 'end') {
      stops.push({ id: `step-${instruction.id}`, kind: 'step', distanceM: instruction.distanceM, lngLat: instruction.lngLat, label: instruction.text });
    }
  }

  const shown: TraceEvent[] = [];
  for (const event of locateOnLine(path.coords, events)) {
    if (event.offM > EVENT_MAX_OFF_M) continue;
    stops.push({
      id: `event-${shown.length}`,
      kind: 'alert',
      distanceM: event.alongM,
      lngLat: event.lngLat,
      label: event.label,
      detail: KIND_INFO[event.kind].label,
      level: event.level,
      lengthM: event.lengthM,
      glyph: KIND_INFO[event.kind].glyph,
      eventIndex: shown.length,
    });
    shown.push(event);
  }

  for (const poi of locateOnLine(path.coords, pois)) {
    if (poi.offM > POI_MAX_OFF_M) continue;
    stops.push({
      id: `poi-${poi.id}`,
      kind: 'poi',
      distanceM: poi.alongM,
      lngLat: poi.lngLat,
      label: poi.name,
      detail: POI_INFO[poi.kind].label,
      glyph: POI_INFO[poi.kind].glyph,
      color: POI_INFO[poi.kind].color,
      poiKind: poi.kind,
    });
  }

  for (const mark of locateOnLine(path.coords, marks)) {
    if (mark.offM > MARK_NEAR_M) continue;
    const info = MARK_INFO[mark.kind];
    const warning = WARNING_MARKS.has(mark.kind);
    stops.push({
      id: `mark-${mark.id}`,
      kind: warning ? 'alert' : 'poi',
      distanceM: mark.alongM,
      lngLat: mark.lngLat,
      label: mark.note ? `${info.label} : ${mark.note}` : info.label,
      detail: 'Repère posé en roulant',
      level: warning ? 2 : undefined,
      glyph: info.glyph,
      color: info.color,
    });
  }

  return { stops: sortStops(stops), events: shown };
}

export type StopGroups = Record<StopKind, Stop[]>;

export function groupStops(stops: Stop[]): StopGroups {
  const groups: StopGroups = { place: [], turn: [], step: [], alert: [], poi: [] };
  for (const stop of stops) groups[stop.kind].push(stop);
  return groups;
}

// Premier jalon de la liste (triée) dont la distance atteint distanceM.
function firstFrom(list: Stop[], distanceM: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].distanceM < distanceM) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface SlopeProfile {
  dist: number[];
  ele: number[];
  // Pente (%) autour de chaque échantillon.
  slopes: number[];
  coords: LngLat[];
}

export function slopeProfile(series: Series): SlopeProfile {
  return { ...series, slopes: slopeSeries(series.dist, series.ele) };
}

export const slopeAt = (profile: SlopeProfile, distanceM: number): number => eleAtDistance(profile.dist, profile.slopes, distanceM);

// Au-delà, c'est une erreur du modèle de terrain (raccord de tuiles, tunnel, pont) et non une pente : on ne l'affiche pas.
const MAX_PLAUSIBLE_PCT = 60;
const plausible = (pct: number): number => Math.max(-MAX_PLAUSIBLE_PCT, Math.min(MAX_PLAUSIBLE_PCT, pct));

export interface SlopeLine {
  coords: LngLat[];
  color: string;
}

// Le tracé découpé en tronçons de même niveau de pente, chacun avec sa couleur (celle du profil d'altitude).
export function slopeLines(profile: SlopeProfile): SlopeLine[] {
  return slopeRuns(profile.dist, profile.ele).map((run) => ({ coords: profile.coords.slice(run.from, run.to + 1), color: SLOPE_BANDS[run.band].color }));
}

export interface SlopeLabel {
  lngLat: LngLat;
  text: string;
  color: string;
  // Couleur du texte lisible sur `color`.
  ink: string;
}

const STEEP_DOWN_COLOR = '#475569';

// Étiquette « 12 % » au milieu de chaque tronçon raide (montée ou descente d'au moins minPct %, sur au moins minLenM), les plus raides d'abord si max est dépassé.
export function slopeLabels(profile: SlopeProfile, minPct = 10, minLenM = 100, max = 120): SlopeLabel[] {
  const { dist, ele, slopes, coords } = profile;
  const found: (SlopeLabel & { abs: number })[] = [];
  let from = -1;
  const close = (to: number) => {
    if (from < 0) return;
    const length = dist[to] - dist[from];
    const avg = length > 0 ? ((ele[to] - ele[from]) / length) * 100 : 0;
    if (length >= minLenM && Math.abs(avg) <= MAX_PLAUSIBLE_PCT) {
      const middle = coords[(from + to) >> 1];
      const color = avg > 0 ? slopeColor(avg) : STEEP_DOWN_COLOR;
      found.push({ lngLat: middle, text: `${avg > 0 ? '+' : '−'}${Math.round(Math.abs(avg))} %`, color, ink: avg > 0 && slopeBandIndex(avg) <= 3 ? '#111827' : '#ffffff', abs: Math.abs(avg) });
    }
    from = -1;
  };
  for (let i = 0; i < slopes.length; i++) {
    const steep = Math.abs(slopes[i]) >= minPct;
    if (steep && from >= 0 && Math.sign(slopes[i]) !== Math.sign(slopes[from])) close(i - 1);
    if (steep && from < 0) from = i;
    else if (!steep) close(i - 1);
  }
  close(slopes.length - 1);
  return found
    .sort((a, b) => b.abs - a.abs)
    .slice(0, max)
    .map(({ abs: _abs, ...label }) => label);
}

export interface HudModel {
  totalM: number;
  groups: StopGroups;
  slope: SlopeProfile | null;
  surface: SurfaceRun[];
}

export interface Hud {
  remainingM: number;
  slopePct: number | null;
  eleM: number | null;
  surface: SurfaceKind | null;
  // Localité : traversée (inside) ou prochaine ; distanceM positif devant, négatif derrière.
  place: { stop: Stop; inside: boolean; distanceM: number } | null;
  // Prochaine direction, étape ou arrivée.
  direction: { stop: Stop; distanceM: number } | null;
  // Prochain passage difficile ou réglementé (ou celui où l'on est).
  alert: { stop: Stop; distanceM: number } | null;
  poi: { stop: Stop; distanceM: number } | null;
}

function placeAt(list: Stop[], distanceM: number): Hud['place'] {
  const i = firstFrom(list, distanceM);
  const behind = list[i - 1];
  const ahead = list[i];
  const nearest = [behind, ahead].filter((s): s is Stop => !!s).sort((a, b) => Math.abs(a.distanceM - distanceM) - Math.abs(b.distanceM - distanceM))[0];
  if (nearest && Math.abs(nearest.distanceM - distanceM) <= PLACE_INSIDE_M[nearest.placeClass!]) {
    return { stop: nearest, inside: true, distanceM: nearest.distanceM - distanceM };
  }
  return ahead ? { stop: ahead, inside: false, distanceM: ahead.distanceM - distanceM } : null;
}

function nextOf(list: Stop[], distanceM: number, withinM: number): { stop: Stop; distanceM: number } | null {
  const stop = list[firstFrom(list, distanceM - PASSED_M)];
  return stop && stop.distanceM - distanceM <= withinM ? { stop, distanceM: stop.distanceM - distanceM } : null;
}

// Passage où l'on se trouve, sinon le prochain à moins de ALERT_AHEAD_M.
function alertAt(list: Stop[], distanceM: number): Hud['alert'] {
  const current = list.find((s) => s.distanceM <= distanceM && distanceM <= s.distanceM + (s.lengthM ?? 0));
  if (current) return { stop: current, distanceM: 0 };
  return nextOf(list, distanceM, ALERT_AHEAD_M);
}

export function hudAt(model: HudModel, distanceM: number): Hud {
  const { groups } = model;
  const turn = nextOf(groups.turn, distanceM, Infinity);
  const step = nextOf(groups.step, distanceM, Infinity);
  const direction = turn && step ? (turn.distanceM <= step.distanceM ? turn : step) : (turn ?? step);
  const surface = [...model.surface].reverse().find(([start]) => start <= distanceM)?.[1] ?? null;
  return {
    remainingM: Math.max(0, model.totalM - distanceM),
    slopePct: model.slope ? plausible(slopeAt(model.slope, distanceM)) : null,
    eleM: model.slope ? eleAtDistance(model.slope.dist, model.slope.ele, distanceM) : null,
    surface,
    place: placeAt(groups.place, distanceM),
    direction,
    alert: alertAt(groups.alert, distanceM),
    poi: nextOf(groups.poi, distanceM, POI_AHEAD_M),
  };
}
