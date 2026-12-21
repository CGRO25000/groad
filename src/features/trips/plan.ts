import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import type { Rating } from '@/features/analysis/types';
import { capacityOf, rangeM, resourceOf, usableRangeM } from '@/features/autonomy/autonomy';
import type { Vehicle } from '@/features/garage/garageStore';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { sunTimes } from '@/features/weather/sun';
import { formatDistance, formatDuration } from '@/lib/format';
import { haversineM } from '@/lib/geo';
import { DEFAULT_BREAK_MIN, DEFAULT_START_TIME, infoOf, type StageInfo, type Trip } from './types';

// Au-delà de cet écart, deux étapes consécutives ne se rejoignent pas.
export const GAP_WARN_M = 1000;
const LODGING_KINDS = new Set(['camp', 'lodging']);
// Arrivée à moins de ce délai du coucher du soleil : déjà trop tard pour s'installer sans lumière.
const SUNSET_MARGIN_MS = 15 * 60_000;

// Ce que les traces enregistrées pendant l'étape ont réellement donné.
export interface StageActual {
  distanceM: number;
  durationS: number;
  movingS: number;
  ascentM: number | null;
  maxSpeedMs: number;
  tracks: number;
}

export interface StagePlan {
  routeId: string;
  // null si le parcours a été supprimé depuis.
  route: Route | null;
  // Numéro de l'étape (1, 2, 3…), indépendant des jours de repos.
  day: number;
  // Date du jour de l'étape, ou null sans date de départ.
  date: Date | null;
  distanceM: number;
  // Durée de conduite estimée, sans les pauses.
  durationS: number;
  ascentM: number | null;
  descentM: number | null;
  rating: Rating | null;
  // Passages difficiles ou réglementés (niveau 2 et plus) relevés sur l'étape.
  alerts: number;
  // Hébergements (camping, hôtel…) notés sur l'étape.
  lodgings: number;
  info: StageInfo;
  // Départ et arrivée prévus, pauses comprises ; null sans date.
  departure: Date | null;
  arrival: Date | null;
  // Coucher du soleil à l'arrivée, quand la date est connue.
  sunset: Date | null;
  // Carburant estimé (L) et ravitaillements à prévoir, avec le véhicule du voyage ; null sans consommation connue.
  fuelL: number | null;
  fuelStops: number;
  // Hébergement et frais divers saisis pour l'étape.
  cost: number;
  done: boolean;
  actual: StageActual | null;
  warnings: string[];
}

export interface TripPlan {
  stages: StagePlan[];
  distanceM: number;
  durationS: number;
  ascentM: number | null;
  descentM: number | null;
  // Nombre d'étapes.
  days: number;
  // Jours du calendrier, repos compris.
  calendarDays: number;
  restDays: number;
  endDate: Date | null;
}

export interface PlanContext {
  tracks?: Track[];
  vehicle?: Vehicle | null;
}

export function dayOf(startDate: string | undefined, offset: number): Date | null {
  if (!startDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + offset);
}

export function atTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

export const clock = (date: Date): string => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

// Pauses d'une journée : la durée réglée, réduite sur les petites étapes (pas d'heure de repas pour une demi-heure de route).
export const breakSeconds = (durationS: number, breakMin: number): number => Math.round(breakMin * 60 * Math.min(1, durationS / 10_800));

function actualOf(info: StageInfo, tracks: Map<string, Track>): StageActual | null {
  const found = (info.trackIds ?? []).flatMap((id) => {
    const track = tracks.get(id);
    return track ? [track] : [];
  });
  if (found.length === 0) return null;
  const ascents = found.map((t) => t.stats.ascentM).filter((v): v is number => v !== null);
  return {
    distanceM: found.reduce((sum, t) => sum + t.stats.distanceM, 0),
    durationS: found.reduce((sum, t) => sum + t.stats.durationS, 0),
    movingS: found.reduce((sum, t) => sum + t.stats.movingS, 0),
    ascentM: ascents.length > 0 ? ascents.reduce((a, b) => a + b, 0) : null,
    maxSpeedMs: Math.max(...found.map((t) => t.stats.maxSpeedMs)),
    tracks: found.length,
  };
}

// Bilan d'un voyage : totaux, jour et heures de chaque étape, et ce qui mérite attention (étape trop longue, nuit tombée, étapes qui ne se suivent pas, autonomie).
export function planTrip(trip: Trip, routes: Route[], ctx: PlanContext = {}): TripPlan {
  const byId = new Map(routes.map((r) => [r.id, r]));
  const trackById = new Map((ctx.tracks ?? []).map((t) => [t.id, t]));
  const limitS = trip.maxHoursPerDay * 3600;
  const capacity = capacityOf(ctx.vehicle);
  const breakMin = trip.breakMin ?? DEFAULT_BREAK_MIN;

  // Décalage en jours du calendrier de chaque étape : un jour de repos décale toutes les suivantes.
  const offsets: number[] = [];
  let offset = 0;
  for (const routeId of trip.stageIds) {
    offsets.push(offset);
    offset += 1 + (infoOf(trip, routeId).restAfter ?? 0);
  }

  const stages: StagePlan[] = trip.stageIds.map((routeId, i) => {
    const route = byId.get(routeId) ?? null;
    const info = infoOf(trip, routeId);
    const date = dayOf(trip.startDate, offsets[i]);
    const warnings: string[] = [];
    const base = { routeId, day: i + 1, date, info, done: info.done === true, actual: actualOf(info, trackById), cost: (info.lodgingCost ?? 0) + (info.otherCost ?? 0) };
    if (!route) {
      return {
        ...base,
        route,
        distanceM: 0,
        durationS: 0,
        ascentM: null,
        descentM: null,
        rating: null,
        alerts: 0,
        lodgings: 0,
        departure: null,
        arrival: null,
        sunset: null,
        fuelL: null,
        fuelStops: 0,
        warnings: ['Parcours supprimé : retirez cette étape.'],
      };
    }

    const { distanceM, durationS } = route.stats;
    const path = routePath(route);
    const analysis = analysisOfRoute(route);
    if (durationS > limitS) warnings.push(`Étape longue : ≈ ${formatDuration(durationS)} pour ${trip.maxHoursPerDay} h visées par jour.`);

    const departure = date ? atTime(date, info.startTime ?? trip.startTime ?? DEFAULT_START_TIME) : null;
    const arrival = departure ? new Date(departure.getTime() + (durationS + breakSeconds(durationS, breakMin)) * 1000) : null;
    let sunset: Date | null = null;
    const start = path[0];
    const end = path.at(-1);
    if (departure && arrival && start && end) {
      const atEnd = sunTimes(arrival.getTime(), end[1], end[0]);
      if (atEnd.sunset !== null) {
        sunset = new Date(atEnd.sunset);
        if (arrival.getTime() > atEnd.sunset - SUNSET_MARGIN_MS) {
          warnings.push(`Arrivée vers ${clock(arrival)}, le soleil se couche à ${clock(sunset)} : partez plus tôt ou allégez l'étape.`);
        }
      }
      const atStart = sunTimes(departure.getTime(), start[1], start[0]);
      if (atStart.sunrise !== null && departure.getTime() < atStart.sunrise) {
        warnings.push(`Départ à ${clock(departure)}, avant le lever du soleil (${clock(new Date(atStart.sunrise))}).`);
      }
    }

    let fuelL: number | null = null;
    let fuelStops = 0;
    if (capacity && ctx.vehicle && resourceOf(route.activity) === 'fuel' && resourceOf(ctx.vehicle.activity) === 'fuel') {
      fuelL = ((distanceM / 1000) * capacity.consumption) / 100;
      const range = rangeM('fuel', capacity, null);
      if (range) {
        const usable = usableRangeM(range);
        fuelStops = Math.max(0, Math.ceil(distanceM / usable) - 1);
        const stations = (route.pois ?? []).filter((p) => p.kind === 'fuel').length;
        if (fuelStops > stations) {
          warnings.push(`Autonomie : ${formatDistance(distanceM)} pour ${formatDistance(usable)} utilisables, ${fuelStops} ravitaillement${fuelStops > 1 ? 's' : ''} à prévoir en route.`);
        }
      }
    }

    return {
      ...base,
      route,
      distanceM,
      durationS,
      ascentM: route.stats.ascentM,
      descentM: route.stats.descentM,
      rating: analysis.rating,
      alerts: analysis.events.filter((e) => e.level >= 2).length,
      lodgings: (route.pois ?? []).filter((p) => LODGING_KINDS.has(p.kind)).length,
      departure,
      arrival,
      sunset,
      fuelL,
      fuelStops,
      warnings,
    };
  });

  // Chaque étape doit repartir d'où la précédente s'arrête.
  stages.forEach((stage, i) => {
    const previous = stages[i - 1]?.route;
    if (!stage.route || !previous) return;
    const from = routePath(previous).at(-1);
    const to = routePath(stage.route)[0];
    if (!from || !to) return;
    const gap = haversineM(from, to);
    if (gap > GAP_WARN_M) stage.warnings.push(`À ${formatDistance(gap)} de l'arrivée de l'étape précédente : prévoir un transfert.`);
  });

  const known = stages.filter((s) => s.route);
  const sum = (values: (number | null)[]): number | null => {
    const present = values.filter((v): v is number => v !== null);
    return present.length > 0 ? present.reduce((a, b) => a + b, 0) : null;
  };
  const calendarDays = stages.length === 0 ? 0 : offsets[offsets.length - 1] + 1;
  return {
    stages,
    distanceM: known.reduce((total, s) => total + s.distanceM, 0),
    durationS: known.reduce((total, s) => total + s.durationS, 0),
    ascentM: sum(known.map((s) => s.ascentM)),
    descentM: sum(known.map((s) => s.descentM)),
    days: stages.length,
    calendarDays,
    restDays: calendarDays - stages.length,
    endDate: calendarDays > 0 ? dayOf(trip.startDate, calendarDays - 1) : null,
  };
}
