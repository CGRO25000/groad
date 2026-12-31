import { analyzeRoute } from '@/features/analysis/routeAnalysis';
import { fetchElevations } from '@/features/elevation/terrarium';
import { newIdentity } from '@/features/identity/assign';
import type { Poi } from '@/features/poi/poi';
import { chooseStepM, densify, pathLengthM } from '@/features/routes/geometry';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { computeStats } from '@/features/routes/stats';
import type { Route, StoredLeg } from '@/features/routes/types';
import { interpolateAlong } from '@/lib/geo';
import { BREAK_ID, isAutoStop, isViaPoi, lineBetween, sliceLeg, STAY_ID, VIA_ID } from './autoPlan';
import type { AutoPlanResult, DayPlan } from './autoRoute';
import { withAutoStages } from './tripEdit';
import { useTripsStore } from './tripsStore';

const STOP_LABEL = { lunch: 'Déjeuner', rest: 'Pause', fuel: 'Plein' } as const;
const STOP_NAME = { lunch: 'Pause déjeuner', rest: 'Pause', fuel: 'Ravitaillement' } as const;

export const dayRouteName = (day: DayPlan): string => `Jour ${day.index + 1} · ${day.from.name} → ${day.to.name}`.slice(0, 80);

// Repères d'une journée : pauses (repas, ravitaillement), hébergement proposé, et points d'intérêt devenus sous-étapes du voyage.
export function dayPois(day: DayPlan, result?: Pick<AutoPlanResult, 'waypoints' | 'joined'>): Poi[] {
  const stops = day.stops.map<Poi>((stop, i) => ({
    id: `${BREAK_ID}-${day.index}-${i}`,
    kind: stop.place?.poiKind ?? (stop.kind === 'fuel' ? 'fuel' : stop.kind === 'lunch' ? 'food' : 'other'),
    name: stop.place?.name ?? STOP_NAME[stop.kind],
    lngLat: stop.lngLat,
    note: `${STOP_LABEL[stop.kind]} ≈ ${stop.minutes} min · vers ${stop.at}`,
  }));
  if (day.stay) stops.push({ id: `${STAY_ID}-${day.index}`, kind: day.stay.poiKind, name: day.stay.name, lngLat: day.stay.lngLat, note: 'Nuit proposée' });
  result?.waypoints.forEach((w, i) => {
    const m = result.joined.waypointM[i];
    if (!w.poi || i === 0 || i === result.waypoints.length - 1 || m === undefined) return;
    if (m > day.fromM + 0.5 && m <= day.toM + 0.5) stops.push({ id: `${VIA_ID}-${w.id}`, kind: w.poi, name: w.name, lngLat: w.lngLat });
  });
  return stops;
}

// Parcours d'une journée : le morceau du tracé continu, découpé aux fins de journée, avec ses types de voie, ses passages notables et son profil d'altitude.
export async function buildDayRoute(result: AutoPlanResult, day: DayPlan, id: string, previous: Route | undefined, now: number, signal?: AbortSignal): Promise<Route> {
  const { joined, waypoints } = result;
  const marks = [day.fromM, ...day.vias.map((i) => joined.waypointM[i]), day.toM];
  const legs: StoredLeg[] = [];
  for (let i = 1; i < marks.length; i++) {
    const from = marks[i - 1];
    const to = marks[i];
    const host = joined.legs.find((l) => from >= l.startM - 1 && to <= l.endM + 1);
    if (host) {
      const piece = sliceLeg(host.leg, from - host.startM, to - host.startM);
      legs.push({ coords: piece.coords, split: piece.split, surface: piece.surface.length > 0 ? piece.surface : undefined, events: piece.events, maneuvers: piece.maneuvers });
    } else {
      legs.push({ coords: lineBetween(joined.coords, joined.cum, from, to), split: null });
    }
  }
  const coords = legs.flatMap((leg, i) => (i === 0 ? leg.coords : leg.coords.slice(1)));
  const points = marks.map((m, k) => (k === 0 || k === marks.length - 1 ? interpolateAlong(joined.coords, joined.cum, m) : waypoints[day.vias[k - 1]].lngLat));

  const stepM = chooseStepM(pathLengthM(coords));
  let ele: number[] | null = null;
  try {
    ele = await fetchElevations(densify(coords, stepM).coords, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  const analysis = analyzeRoute({ parts: legs, coords, ele, stepM, activity: result.activity });
  const manual = (previous?.pois ?? []).filter((p) => !isAutoStop(p.id) && !isViaPoi(p.id));
  const pois = [...manual, ...dayPois(day, result)];

  return {
    id,
    name: dayRouteName(day),
    activity: result.activity,
    points,
    closed: false,
    terrain: result.terrain,
    difficulty: 'medium',
    avoid: result.avoid,
    legs,
    events: analysis.events,
    rating: analysis.rating,
    identity: previous?.identity ?? newIdentity(),
    pois: pois.length > 0 ? pois : undefined,
    stepNames: day.vias.map((i) => waypoints[i].name),
    notes: previous?.notes,
    rbNotes: previous?.rbNotes,
    stats: computeStats(coords, result.activity, ele),
    profile: ele ? { stepM, ele: ele.map((v) => Math.round(v * 10) / 10) } : null,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
}

// Crée un parcours par journée et en fait les étapes du voyage ; les parcours du calcul précédent sont remplacés (mêmes identifiants, donc mêmes notes et cases cochées).
export async function applyAutoPlan(tripId: string, result: AutoPlanResult, signal?: AbortSignal): Promise<boolean> {
  const trip = useTripsStore.getState().trips.find((t) => t.id === tripId);
  if (!trip) return false;
  const previousIds = trip.autoRouteIds ?? [];
  const ids = result.days.map((_, i) => previousIds[i] ?? newId());
  const now = Date.now();

  const routes: Route[] = [];
  for (const day of result.days) {
    const previous = useRoutesStore.getState().routes.find((r) => r.id === ids[day.index]);
    routes.push(await buildDayRoute(result, day, ids[day.index], previous, now, signal));
  }
  for (const route of routes) if (!(await useRoutesStore.getState().save(route))) return false;

  const days = result.days.map((d) => ({ suggestedStart: d.suggestedStart, stay: d.stay ? { name: d.stay.name } : null }));
  const saved = await useTripsStore.getState().update(tripId, (t) => withAutoStages(t, ids, days, result.signature));

  // Un parcours du calcul précédent n'a plus de raison d'exister, sauf s'il sert à un autre voyage.
  const elsewhere = new Set(useTripsStore.getState().trips.filter((t) => t.id !== tripId).flatMap((t) => t.stageIds));
  for (const id of previousIds) if (!ids.includes(id) && !elsewhere.has(id)) await useRoutesStore.getState().remove(id);
  return saved;
}
