import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { KIND_INFO, RATING_ORDER, type EventKind, type Level, type Rating } from '@/features/analysis/types';
import type { PoiKind } from '@/features/poi/poi';
import type { Activity } from '@/features/routes/types';
import { routeSplit } from '@/features/routing/path';
import { emptySplit, sumSplits, splitTotalM, terrainM } from '@/features/routing/surfaces';
import type { SurfaceSplit } from '@/features/routing/types';
import { tripCurrency } from './money';
import type { StagePlan, TripPlan } from './plan';
import type { Currency, Trip } from './types';

export interface TripBudget {
  currency: Currency;
  // Carburant total (L) et son coût ; null sans consommation connue (véhicule du garage) ou sans prix.
  fuelL: number | null;
  fuel: number | null;
  lodging: number;
  other: number;
  total: number;
  perRider: number | null;
  perDay: number | null;
}

export interface TripProgress {
  done: number;
  total: number;
  distanceDoneM: number;
  ratio: number;
}

// Statistiques réelles des étapes faites, d'après les traces enregistrées qui leur sont associées.
export interface TripActual {
  stages: number;
  tracks: number;
  distanceM: number;
  durationS: number;
  movingS: number;
  ascentM: number | null;
  maxSpeedMs: number;
  avgSpeedMs: number | null;
}

export interface TripSummary {
  distanceM: number;
  // Conduite estimée, puis avec les pauses.
  durationS: number;
  totalS: number;
  avgDistanceM: number;
  avgDurationS: number;
  longest: StagePlan | null;
  ascentM: number | null;
  descentM: number | null;
  minEleM: number | null;
  maxEleM: number | null;
  split: SurfaceSplit | null;
  terrainShare: number | null;
  ratings: Record<Rating, number>;
  hardest: Rating | null;
  pois: Partial<Record<PoiKind, number>>;
  alerts: number;
  fuelStops: number;
  budget: TripBudget;
  progress: TripProgress;
  actual: TripActual | null;
  // Temps de conduite réel divisé par le temps estimé, sur les étapes faites qui ont une trace : moins de 1 = plus rapide que prévu.
  pace: number | null;
}

const present = (values: (number | null | undefined)[]): number[] => values.filter((v): v is number => typeof v === 'number');

function actualOf(stages: StagePlan[]): TripActual | null {
  const withTracks = stages.filter((s) => s.actual);
  if (withTracks.length === 0) return null;
  const all = withTracks.map((s) => s.actual!);
  const distanceM = all.reduce((sum, a) => sum + a.distanceM, 0);
  const movingS = all.reduce((sum, a) => sum + a.movingS, 0);
  const ascents = present(all.map((a) => a.ascentM));
  return {
    stages: withTracks.length,
    tracks: all.reduce((sum, a) => sum + a.tracks, 0),
    distanceM,
    durationS: all.reduce((sum, a) => sum + a.durationS, 0),
    movingS,
    ascentM: ascents.length > 0 ? ascents.reduce((a, b) => a + b, 0) : null,
    maxSpeedMs: Math.max(...all.map((a) => a.maxSpeedMs)),
    avgSpeedMs: movingS > 0 ? distanceM / movingS : null,
  };
}

export function summarizeTrip(trip: Trip, plan: TripPlan): TripSummary {
  const known = plan.stages.filter((s) => s.route);
  const ratings: Record<Rating, number> = { easy: 0, medium: 0, hard: 0, extreme: 0 };
  const pois: Partial<Record<PoiKind, number>> = {};
  let split: SurfaceSplit | null = null;
  for (const stage of known) {
    if (stage.rating) ratings[stage.rating]++;
    for (const poi of stage.route!.pois ?? []) pois[poi.kind] = (pois[poi.kind] ?? 0) + 1;
    const own = routeSplit(stage.route!);
    if (own) split = sumSplits(split ?? emptySplit(), own);
  }
  const splitTotal = splitTotalM(split);
  const hardest = [...RATING_ORDER].reverse().find((r) => ratings[r] > 0) ?? null;

  const fuelStages = known.filter((s) => s.fuelL !== null);
  const fuelL = fuelStages.length > 0 ? fuelStages.reduce((sum, s) => sum + s.fuelL!, 0) : null;
  const fuel = fuelL !== null && trip.fuelPrice ? fuelL * trip.fuelPrice : null;
  const lodging = plan.stages.reduce((sum, s) => sum + (s.info.lodgingCost ?? 0), 0);
  const other = plan.stages.reduce((sum, s) => sum + (s.info.otherCost ?? 0), 0);
  const total = (fuel ?? 0) + lodging + other;
  const riders = trip.riders ?? 1;

  const done = known.filter((s) => s.done);
  const distanceDoneM = done.reduce((sum, s) => sum + s.distanceM, 0);
  const measured = done.filter((s) => s.actual && s.actual.movingS > 0 && s.durationS > 0);
  const estimated = measured.reduce((sum, s) => sum + s.durationS, 0);
  const moving = measured.reduce((sum, s) => sum + s.actual!.movingS, 0);
  const lows = present(known.map((s) => s.route!.stats.minEleM));
  const highs = present(known.map((s) => s.route!.stats.maxEleM));

  return {
    distanceM: plan.distanceM,
    durationS: plan.durationS,
    totalS: known.reduce((sum, s) => sum + (s.departure && s.arrival ? (s.arrival.getTime() - s.departure.getTime()) / 1000 : s.durationS), 0),
    avgDistanceM: known.length > 0 ? plan.distanceM / known.length : 0,
    avgDurationS: known.length > 0 ? plan.durationS / known.length : 0,
    longest: known.reduce<StagePlan | null>((best, s) => (best === null || s.distanceM > best.distanceM ? s : best), null),
    ascentM: plan.ascentM,
    descentM: plan.descentM,
    minEleM: lows.length > 0 ? Math.min(...lows) : null,
    maxEleM: highs.length > 0 ? Math.max(...highs) : null,
    split,
    terrainShare: split && splitTotal > 0 ? terrainM(split) / splitTotal : null,
    ratings,
    hardest,
    pois,
    alerts: known.reduce((sum, s) => sum + s.alerts, 0),
    fuelStops: known.reduce((sum, s) => sum + s.fuelStops, 0),
    budget: {
      currency: tripCurrency(trip),
      fuelL,
      fuel,
      lodging,
      other,
      total,
      perRider: riders > 1 && total > 0 ? total / riders : null,
      perDay: plan.calendarDays > 0 && total > 0 ? total / plan.calendarDays : null,
    },
    progress: {
      done: done.length,
      total: known.length,
      distanceDoneM,
      ratio: plan.distanceM > 0 ? Math.min(1, distanceDoneM / plan.distanceM) : known.length > 0 ? done.length / known.length : 0,
    },
    actual: actualOf(plan.stages),
    pace: estimated > 0 ? moving / estimated : null,
  };
}

export interface ProfileSample {
  // Distance depuis le départ du voyage (m).
  x: number;
  ele: number;
  stage: number;
}

export interface TripProfile {
  samples: ProfileSample[];
  // Début et fin de chaque étape sur l'axe des distances.
  bounds: { stage: number; startM: number; endM: number }[];
  minEle: number;
  maxEle: number;
  totalM: number;
}

// Profil d'altitude de tout le voyage, étapes bout à bout ; null si aucune étape n'a d'altitudes.
export function tripProfile(plan: TripPlan): TripProfile | null {
  const samples: ProfileSample[] = [];
  const bounds: TripProfile['bounds'] = [];
  let offset = 0;
  for (const stage of plan.stages) {
    if (!stage.route) continue;
    bounds.push({ stage: stage.day, startM: offset, endM: offset + stage.distanceM });
    const profile = stage.route.profile;
    if (profile && profile.ele.length >= 2 && profile.stepM > 0) {
      profile.ele.forEach((ele, i) => samples.push({ x: offset + Math.min(i * profile.stepM, stage.distanceM), ele, stage: stage.day }));
    }
    offset += stage.distanceM;
  }
  if (samples.length < 2) return null;
  const elevations = samples.map((s) => s.ele);
  return { samples, bounds, minEle: Math.min(...elevations), maxEle: Math.max(...elevations), totalM: offset };
}

// Un passage difficile, placé sur l'axe des distances du voyage entier.
export interface DifficultySpan {
  startM: number;
  endM: number;
  level: Level;
  kind: EventKind;
}

export interface DifficultyDay {
  stage: number;
  activity: Activity;
  startM: number;
  endM: number;
  // Note brute du parcours de l'étape ; l'affichage l'ajuste d'après les retours de l'utilisateur.
  rating: Rating;
  spans: DifficultySpan[];
}

// Difficulté de chaque étape (note et passages difficiles), sur le même axe que tripProfile ; la réglementation n'y compte pas, comme dans la note.
export function tripDifficulty(plan: TripPlan): DifficultyDay[] {
  const days: DifficultyDay[] = [];
  let offset = 0;
  for (const stage of plan.stages) {
    if (!stage.route) continue;
    const { events, rating } = analysisOfRoute(stage.route);
    const spans = events
      .filter((e) => KIND_INFO[e.kind].group === 'difficulty')
      .map((e) => ({ startM: offset + Math.min(e.distanceM, stage.distanceM), endM: offset + Math.min(e.distanceM + e.lengthM, stage.distanceM), level: e.level, kind: e.kind }));
    days.push({ stage: stage.day, activity: stage.route.activity, startM: offset, endM: offset + stage.distanceM, rating, spans });
    offset += stage.distanceM;
  }
  return days;
}
