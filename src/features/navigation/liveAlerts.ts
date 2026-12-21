import { alertText, clock } from '@/features/weather/format';
import { fetchForecast } from '@/features/weather/openMeteo';
import { alertsOf, readingAt, sampleDistances, type Sample } from '@/features/weather/plan';
import { lightAlong, sunTimes } from '@/features/weather/sun';
import { interpolateAlong, type LngLat } from '@/lib/geo';
import type { NavPath } from './types';

const DUSK_WINDOW_MS = 45 * 60_000;
const DUSK_MARGIN_MS = 5 * 60_000;

export interface DuskWarning {
  minutes: number;
  sunsetMs: number;
  arrivalMs: number;
}

// À moins de 45 min du coucher du soleil, quand l'arrivée prévue tombe après (ou juste avant) : prévient avant que la nuit ne tombe.
export function duskWarning(at: LngLat, nowMs: number, remainingS: number): DuskWarning | null {
  const { sunset } = sunTimes(nowMs, at[1], at[0]);
  if (sunset === null) return null;
  const until = sunset - nowMs;
  if (until <= 0 || until > DUSK_WINDOW_MS) return null;
  const arrivalMs = nowMs + remainingS * 1000;
  return arrivalMs > sunset - DUSK_MARGIN_MS ? { minutes: Math.max(1, Math.round(until / 60_000)), sunsetMs: sunset, arrivalMs } : null;
}

// Au départ : phrase à afficher si le parcours se termine (ou se fait) de nuit, avec l'heure d'arrivée estimée ; null sinon.
export function nightNote(path: NavPath, startMs: number, durationS: number): string | null {
  if (path.coords.length < 2 || durationS <= 0) return null;
  const light = lightAlong(path.coords, path.cum, startMs, durationS * 1000);
  if (!light.finishesAtNight && !light.startsAtNight) return null;
  const dusk = light.events.find((e) => e.kind === 'sunset');
  if (light.startsAtNight && light.finishesAtNight && !dusk) return `Parcours de nuit : le soleil est couché (arrivée vers ${clock(light.arrivalMs)}).`;
  if (light.finishesAtNight && dusk) return `Vous finirez de nuit : coucher du soleil vers ${clock(dusk.ms)}, arrivée vers ${clock(light.arrivalMs)}.`;
  return null;
}

// Au départ, avec l'accord de l'utilisateur : pluie, vent, gel, chaleur ou orage prévus sur le reste du parcours (null s'il n'y a rien de notable).
export async function weatherNote(path: NavPath, startMs: number, durationS: number, signal: AbortSignal): Promise<string | null> {
  if (path.totalM <= 0 || durationS <= 0) return null;
  const distances = sampleDistances(path.totalM);
  const points = distances.map((d) => interpolateAlong(path.coords, path.cum, d));
  const hourly = await fetchForecast(points, signal);
  const samples: Sample[] = points.map((lngLat, i) => {
    const ms = startMs + durationS * 1000 * (distances[i] / path.totalM);
    return { alongM: distances[i], ms, lngLat, reading: readingAt(hourly[i], ms) };
  });
  const alerts = alertsOf(samples);
  return alerts.length === 0 ? null : `Météo prévue : ${alerts.slice(0, 2).map(alertText).join(' ')}`;
}
