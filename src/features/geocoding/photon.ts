import { isOffline, onlineFetch } from '@/features/offline/offlineMode';
import { haversineM, type LngLat } from '@/lib/geo';

export interface Place {
  id: string;
  label: string;
  detail: string;
  lngLat: LngLat;
  source?: 'open-meteo';
}

export const GEOCODER_URL = 'https://photon.komoot.io/api/';
export const GEOCODER_HOST = new URL(GEOCODER_URL).host;
export const FALLBACK_GEOCODER_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const FALLBACK_GEOCODER_HOST = new URL(FALLBACK_GEOCODER_URL).host;
const SEARCH_TIMEOUT_MS = 4_000;

export class GeocodingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeocodingError';
  }
}

interface PhotonFeature {
  geometry?: { coordinates?: number[] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
  };
}

// Libellé principal (nom du lieu, ou numéro et rue) et détail (code postal, commune, pays).
export function parsePhoton(json: unknown): Place[] {
  const features = (json as { features?: PhotonFeature[] } | null)?.features ?? [];
  const seen = new Set<string>();
  const places: Place[] = [];

  for (const feature of features) {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const p = feature.properties;
    if (!p || typeof lng !== 'number' || typeof lat !== 'number') continue;

    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const label = p.name ?? (street || p.city || p.state || p.country);
    if (!label) continue;

    const locality = [p.postcode, p.city ?? p.district].filter(Boolean).join(' ');
    const detail = [p.name && street ? street : null, locality || null, p.country ?? null].filter(Boolean).join(', ');
    const id = `${label}|${detail}`;
    if (seen.has(id)) continue;
    seen.add(id);
    places.push({ id, label, detail, lngLat: [lng, lat] });
  }
  return places;
}

export function parseFallback(json: unknown): Place[] {
  if (!json || typeof json !== 'object' || !('results' in json) || !Array.isArray(json.results)) return [];
  return json.results.flatMap((result: unknown) => {
    if (!result || typeof result !== 'object') return [];
    const place = result as Record<string, unknown>;
    if (typeof place.id !== 'number' || typeof place.name !== 'string' || typeof place.latitude !== 'number' || typeof place.longitude !== 'number' ||
        !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude) || Math.abs(place.latitude) > 90 || Math.abs(place.longitude) > 180) return [];
    const postcode = Array.isArray(place.postcodes) && typeof place.postcodes[0] === 'string' ? place.postcodes[0] : null;
    const detail = [postcode, place.admin2, place.admin1, place.country].filter((value): value is string => typeof value === 'string' && value.length > 0).join(', ');
    return [{ id: `open-meteo:${place.id}`, label: place.name, detail: ['Ville', detail].filter(Boolean).join(' · '), lngLat: [place.longitude, place.latitude] as LngLat, source: 'open-meteo' as const }];
  });
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, SEARCH_TIMEOUT_MS);
  try {
    const response = await onlineFetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function searchPlaces(query: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: query.trim(), limit: '6', lang: 'fr' });
  if (near) {
    params.set('lon', near[0].toFixed(4));
    params.set('lat', near[1].toFixed(4));
  }

  try {
    return parsePhoton(await fetchJson(`${GEOCODER_URL}?${params}`, signal));
  } catch (error) {
    if (signal.aborted) throw error;
    if (isOffline()) throw new GeocodingError("Recherche d'adresse indisponible : connexion Internet requise.");
  }

  const fallbackParams = new URLSearchParams({ name: query.trim(), count: '6', language: 'fr', format: 'json' });
  let places: Place[];
  try {
    places = parseFallback(await fetchJson(`${FALLBACK_GEOCODER_URL}?${fallbackParams}`, signal));
  } catch (error) {
    if (signal.aborted) throw error;
    throw new GeocodingError("Recherche d'adresse momentanément indisponible. Vérifiez la connexion et réessayez.");
  }
  if (places.length === 0) throw new GeocodingError("Service d'adresses indisponible : la recherche de secours ne trouve que des villes. Essayez le nom d'une commune.");
  return near ? places.sort((first, second) => haversineM(near, first.lngLat) - haversineM(near, second.lngLat)) : places;
}
