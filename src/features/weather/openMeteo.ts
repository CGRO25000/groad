import type { LngLat } from '@/lib/geo';
import { onlineFetch } from '@/features/offline/offlineMode';

// Service public et gratuit (usage non commercial, sans clé) ; données sous licence CC BY 4.0 : l'attribution est affichée avec les résultats.
export const WEATHER_HOST = 'api.open-meteo.com';
const ENDPOINT = `https://${WEATHER_HOST}/v1/forecast`;
const FORECAST_DAYS = 7;
const HOURLY = ['temperature_2m', 'precipitation', 'precipitation_probability', 'wind_speed_10m', 'wind_gusts_10m', 'weather_code'] as const;

export class WeatherError extends Error {}

export interface Hourly {
  // Instants (ms) des prévisions, de l'heure pleine en heure pleine.
  times: number[];
  tempC: (number | null)[];
  precipMm: (number | null)[];
  precipProb: (number | null)[];
  windKmh: (number | null)[];
  gustKmh: (number | null)[];
  code: (number | null)[];
}

// Seules des coordonnées arrondies à 0,01° (environ 1 km) quittent l'appareil : ni nom de parcours, ni identifiant, ni horaires.
const round2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

export function forecastUrl(points: LngLat[]): string {
  const query = [
    `latitude=${points.map(([, lat]) => round2(lat)).join(',')}`,
    `longitude=${points.map(([lng]) => round2(lng)).join(',')}`,
    `hourly=${HOURLY.join(',')}`,
    'wind_speed_unit=kmh',
    'timeformat=unixtime',
    'timezone=GMT',
    `forecast_days=${FORECAST_DAYS}`,
  ];
  return `${ENDPOINT}?${query.join('&')}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function series(v: unknown, length: number): (number | null)[] {
  if (!Array.isArray(v) || v.length !== length) throw new WeatherError('Réponse du service météo inattendue.');
  return v.map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : null));
}

// Lit la réponse (un objet pour un point, une liste pour plusieurs) en vérifiant sa forme : rien n'est repris tel quel.
export function parseForecast(json: unknown, expected: number): Hourly[] {
  const items = Array.isArray(json) ? json : [json];
  if (items.length !== expected) throw new WeatherError('Réponse du service météo inattendue.');
  return items.map((item) => {
    const hourly = isObject(item) && isObject(item.hourly) ? item.hourly : null;
    if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0 || hourly.time.length > 24 * 20) {
      throw new WeatherError('Réponse du service météo inattendue.');
    }
    const times = hourly.time.map((t) => (typeof t === 'number' && Number.isFinite(t) ? t * 1000 : NaN));
    if (times.some(Number.isNaN)) throw new WeatherError('Réponse du service météo inattendue.');
    const n = times.length;
    return {
      times,
      tempC: series(hourly.temperature_2m, n),
      precipMm: series(hourly.precipitation, n),
      precipProb: series(hourly.precipitation_probability, n),
      windKmh: series(hourly.wind_speed_10m, n),
      gustKmh: series(hourly.wind_gusts_10m, n),
      code: series(hourly.weather_code, n),
    };
  });
}

export async function fetchForecast(points: LngLat[], signal: AbortSignal): Promise<Hourly[]> {
  let response: Response;
  try {
    response = await onlineFetch(forecastUrl(points), { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new WeatherError('Service météo injoignable : vérifiez la connexion.');
  }
  if (response.status === 429) throw new WeatherError('Service météo saturé : réessayez dans quelques minutes.');
  if (!response.ok) throw new WeatherError(`Service météo indisponible (${response.status}).`);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new WeatherError('Réponse du service météo illisible.');
  }
  return parseForecast(json, points.length);
}
