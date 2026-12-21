import { interpolateAlong, type LngLat } from '@/lib/geo';

// Hauteur du centre du soleil au lever et au coucher (réfraction et rayon du disque compris).
export const SUN_HORIZON_DEG = -0.833;

const RAD = Math.PI / 180;
const HOUR_MS = 3_600_000;

// Hauteur du soleil au-dessus de l'horizon (°), algorithme astronomique de la NOAA : précis à quelques minutes sur les heures de lever et de coucher.
export function sunElevationDeg(ms: number, lat: number, lng: number): number {
  const jd = ms / 86_400_000 + 2_440_587.5;
  const t = (jd - 2_451_545) / 36_525;
  const l0 = (280.46646 + 36_000.76983 * t) % 360;
  const m = 357.52911 + 35_999.05029 * t;
  const e = 0.016708634 - 0.000042037 * t;
  const mr = m * RAD;
  const c =
    (1.914602 - 0.004817 * t) * Math.sin(mr) + (0.019993 - 0.000101 * t) * Math.sin(2 * mr) + 0.000289 * Math.sin(3 * mr);
  const omega = 125.04 - 1934.136 * t;
  const lambda = (l0 + c - 0.00569 - 0.00478 * Math.sin(omega * RAD)) * RAD;
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega * RAD)) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const y = Math.tan(eps / 2) ** 2;
  const l0r = l0 * RAD;
  const eqTimeMin =
    4 *
    (y * Math.sin(2 * l0r) -
      2 * e * Math.sin(mr) +
      4 * e * y * Math.sin(mr) * Math.cos(2 * l0r) -
      0.5 * y * y * Math.sin(4 * l0r) -
      1.25 * e * e * Math.sin(2 * mr)) /
    RAD;
  const utcMin = (((ms / 60_000) % 1440) + 1440) % 1440;
  const solarMin = (((utcMin + eqTimeMin + 4 * lng) % 1440) + 1440) % 1440;
  const hour = (solarMin / 4 - 180) * RAD;
  const latR = lat * RAD;
  const cosZenith = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(hour);
  return 90 - Math.acos(Math.min(1, Math.max(-1, cosZenith))) / RAD;
}

export interface SunTimes {
  sunrise: number | null;
  sunset: number | null;
  // Jour ou nuit polaire : le soleil ne se couche ou ne se lève pas ce jour-là.
  polar: 'day' | 'night' | null;
}

// Cherche l'instant où la hauteur du soleil franchit l'horizon entre deux instants (dichotomie, à la seconde près).
function crossing(from: number, to: number, lat: number, lng: number): number | null {
  const sign = (ms: number) => sunElevationDeg(ms, lat, lng) > SUN_HORIZON_DEG;
  if (sign(from) === sign(to)) return null;
  let lo = from;
  let hi = to;
  const loSign = sign(lo);
  while (hi - lo > 1000) {
    const mid = (lo + hi) / 2;
    if (sign(mid) === loSign) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

// Lever et coucher du soleil du jour solaire (de minuit solaire à minuit solaire) qui contient l'instant donné, au lieu donné.
export function sunTimes(refMs: number, lat: number, lng: number): SunTimes {
  const dayStart = Math.floor(refMs / 86_400_000) * 86_400_000;
  let noon = dayStart + (12 - lng / 15) * HOUR_MS;
  while (noon - refMs > 12 * HOUR_MS) noon -= 24 * HOUR_MS;
  while (refMs - noon > 12 * HOUR_MS) noon += 24 * HOUR_MS;
  if (sunElevationDeg(noon, lat, lng) <= SUN_HORIZON_DEG) return { sunrise: null, sunset: null, polar: 'night' };
  if (sunElevationDeg(noon - 12 * HOUR_MS, lat, lng) > SUN_HORIZON_DEG) return { sunrise: null, sunset: null, polar: 'day' };
  return {
    sunrise: crossing(noon - 12 * HOUR_MS, noon, lat, lng),
    sunset: crossing(noon, noon + 12 * HOUR_MS, lat, lng),
    polar: null,
  };
}

export interface LightEvent {
  kind: 'sunset' | 'sunrise';
  ms: number;
  // Distance depuis le départ où l'événement a lieu, en supposant une allure régulière.
  alongM: number;
}

export interface LightReport {
  startsAtNight: boolean;
  finishesAtNight: boolean;
  arrivalMs: number;
  events: LightEvent[];
}

const STEPS = 96;

// Lumière du jour le long du parcours : à chaque point, on compare l'heure de passage (allure régulière) à la hauteur du soleil à cet endroit.
export function lightAlong(line: LngLat[], cum: number[], depMs: number, durationMs: number): LightReport {
  const totalM = cum[cum.length - 1] ?? 0;
  const arrivalMs = depMs + durationMs;
  const at = (t: number) => {
    const [lng, lat] = totalM > 0 ? interpolateAlong(line, cum, t * totalM) : line[0];
    return sunElevationDeg(depMs + t * durationMs, lat, lng) > SUN_HORIZON_DEG;
  };
  const events: LightEvent[] = [];
  let prevT = 0;
  let prevDay = at(0);
  const startsAtNight = !prevDay;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    const day = at(t);
    if (day !== prevDay) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (at(mid) === prevDay) lo = mid;
        else hi = mid;
      }
      const f = (lo + hi) / 2;
      events.push({ kind: day ? 'sunrise' : 'sunset', ms: Math.round(depMs + f * durationMs), alongM: f * totalM });
    }
    prevT = t;
    prevDay = day;
  }
  return { startsAtNight, finishesAtNight: !prevDay, arrivalMs, events };
}
