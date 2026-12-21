import { onlineFetch } from '@/features/offline/offlineMode';
import type { LngLat } from '@/lib/geo';

export interface Place {
  id: string;
  label: string;
  detail: string;
  lngLat: LngLat;
}

export const GEOCODER_URL = 'https://photon.komoot.io/api/';
export const GEOCODER_HOST = new URL(GEOCODER_URL).host;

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

export async function searchPlaces(query: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: query.trim(), limit: '6', lang: 'fr' });
  if (near) {
    params.set('lon', near[0].toFixed(4));
    params.set('lat', near[1].toFixed(4));
  }

  let res: Response;
  try {
    res = await onlineFetch(`${GEOCODER_URL}?${params}`, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new GeocodingError("Recherche d'adresse indisponible : connexion Internet requise.");
  }
  if (!res.ok) throw new GeocodingError(`Recherche d'adresse refusée par le serveur (${res.status}).`);
  return parsePhoton(await res.json());
}
