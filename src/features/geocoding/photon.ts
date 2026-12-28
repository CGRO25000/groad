import { isOffline, onlineFetch } from '@/features/offline/offlineMode';
import { haversineM, type LngLat } from '@/lib/geo';
import { matchScore, recoveryQueries, searchWords } from './textMatch';

export interface Place {
  id: string;
  label: string;
  detail: string;
  lngLat: LngLat;
  // Adresse (rue, numéro), commune ou lieu nommé : choisit le pictogramme de la liste.
  kind?: 'address' | 'city' | 'place';
  source?: 'open-meteo' | 'nominatim';
  // Nom proche de la saisie sans lui être identique (faute de frappe, nom voisin).
  approx?: boolean;
  // Arrêt, quai, balise… : classé après les communes, rues et lieux de même nom.
  transit?: boolean;
}

export const GEOCODER_URL = 'https://photon.komoot.io/api/';
export const GEOCODER_HOST = new URL(GEOCODER_URL).host;
// Adresses exactes (numéro de rue) : en secours de Photon, et à la demande de l'utilisateur. Jamais à chaque frappe (politique d'usage de Nominatim).
export const EXACT_GEOCODER_URL = 'https://nominatim.openstreetmap.org/search';
export const EXACT_GEOCODER_HOST = new URL(EXACT_GEOCODER_URL).host;
export const FALLBACK_GEOCODER_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const FALLBACK_GEOCODER_HOST = new URL(FALLBACK_GEOCODER_URL).host;
const SEARCH_TIMEOUT_MS = 4_000;
const EXACT_TIMEOUT_MS = 6_000;
// Nominatim n'accepte pas plus d'une requête par seconde.
const EXACT_MIN_GAP_MS = 1_100;
// Photon renvoie plus de lieux qu'on n'en affiche : les arrêts de même nom ne doivent pas chasser la commune de la liste.
const PHOTON_LIMIT = '10';
const MAX_RESULTS = 6;
// En deçà, le nom diffère de la saisie (faute de frappe ou nom voisin).
const GOOD_SCORE = 0.8;
// Distance en deçà de laquelle un lieu n'est plus « près de la carte ».
const NEARBY_M = 150_000;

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
    type?: string;
    osm_key?: string;
    osm_value?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
  };
}

const CITY_TYPES = new Set(['city', 'town', 'village', 'locality', 'district', 'county', 'state', 'country']);
const TRANSIT_VALUES = new Set(['stop', 'platform', 'halt', 'tram_stop', 'bus_stop', 'stop_position', 'guidepost', 'boundary_stone', 'milestone', 'car_sharing', 'bicycle_parking']);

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
    // Les arrêts d'une même gare (un par quai) ne font qu'une ligne.
    const transit = TRANSIT_VALUES.has(p.osm_value ?? '');
    const key = transit ? `transit|${label}|${p.city ?? p.district ?? ''}` : id;
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = p.housenumber || p.type === 'house' || p.type === 'street' ? 'address' : p.type && CITY_TYPES.has(p.type) ? 'city' : 'place';
    places.push({ id, label, detail, lngLat: [lng, lat], kind, ...(transit ? { transit: true } : {}) });
  }
  return places;
}

interface NominatimItem {
  place_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  addresstype?: string;
  address?: Record<string, string | undefined>;
}

const NOMINATIM_CITY_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'suburb', 'county', 'state', 'country']);

// Réponse de Nominatim (format jsonv2, addressdetails=1) : numéro et rue en libellé, code postal et commune en détail.
export function parseNominatim(json: unknown): Place[] {
  if (!Array.isArray(json)) return [];
  const seen = new Set<string>();
  const places: Place[] = [];

  for (const raw of json as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as NominatimItem;
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const a = item.address ?? {};

    const street = [a.house_number, a.road ?? a.pedestrian ?? a.path ?? a.footway].filter(Boolean).join(' ');
    const town = a.city ?? a.town ?? a.village ?? a.municipality ?? a.hamlet ?? a.suburb;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const label = name || street || town || a.state || a.country || (item.display_name ?? '').split(',')[0].trim();
    if (!label) continue;

    const locality = [a.postcode, town].filter(Boolean).join(' ');
    const detail = [name && street ? street : null, locality || null, a.country ?? null].filter(Boolean).join(', ');
    const id = `nominatim:${item.place_id ?? `${label}|${detail}`}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const kind = a.house_number || street ? 'address' : item.addresstype && NOMINATIM_CITY_TYPES.has(item.addresstype) ? 'city' : 'place';
    places.push({ id, label, detail, lngLat: [lng, lat], kind, source: 'nominatim' });
  }
  return places;
}

// Vrai quand la saisie ressemble à une adresse précise : un numéro suivi ou précédé d'un nom de rue (« 12 rue du Midi », « Rue du Midi 12, Bienne »).
export function looksLikeAddress(query: string): boolean {
  return /(^|[\s,])\d{1,4}\s?[a-z]?(?=[\s,]|$)/i.test(query) && /[a-z\u00c0-\u024f]{3,}/i.test(query);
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
    return [{ id: `open-meteo:${place.id}`, label: place.name, detail: ['Ville', detail].filter(Boolean).join(' · '), lngLat: [place.longitude, place.latitude] as LngLat, kind: 'city' as const, source: 'open-meteo' as const }];
  });
}

// Classe les lieux par ressemblance avec la saisie (fautes de frappe, accents et abréviations tolérés), puis commune avant arrêt, puis proximité de la carte ;
// à ressemblance voisine, l'ordre du service est conservé. Les noms qui ne sont pas identiques à la saisie sont marqués `approx`.
export function rankPlaces(query: string, places: Place[], near: LngLat | null): Place[] {
  const words = searchWords(query);
  return places
    .map((place, index) => {
      const score = matchScore(words, place.label, place.detail);
      const kilometres = near ? haversineM(near, place.lngLat) / 1000 : 0;
      const rank = score - (place.transit ? 0.12 : 0) + (place.kind === 'city' ? 0.03 : 0) - Math.min(0.45, 0.15 * Math.log10(1 + kilometres / 10));
      return { place: score < GOOD_SCORE ? { ...place, approx: true } : place, index, bucket: Math.floor(rank * 20) };
    })
    .sort((first, second) => second.bucket - first.bucket || first.index - second.index)
    .map((entry) => entry.place);
}

async function fetchJson(url: string, signal: AbortSignal, timeoutMs = SEARCH_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await onlineFetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

// Instant avant lequel Nominatim ne doit pas être interrogé de nouveau.
let exactNextAt = 0;
// Photon injoignable (réseau d'entreprise, panne) : on ne le réessaie pas à chaque frappe, ce qui ferait attendre son délai à chaque fois.
const PHOTON_PAUSE_MS = 30_000;
let photonPausedUntil = 0;

export function resetExactGate(): void {
  exactNextAt = 0;
  photonPausedUntil = 0;
}

function waitForTurn(signal: AbortSignal): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, exactNextAt);
  exactNextAt = at + EXACT_MIN_GAP_MS;
  if (at === now) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, at - now);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}

// Adresse exacte (numéro, rue, commune) : la zone affichée oriente la réponse sans la limiter.
async function searchExact(query: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  await waitForTurn(signal);
  const params = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '6', dedupe: '1', 'accept-language': 'fr' });
  if (near) {
    const d = 0.7;
    params.set('viewbox', [near[0] - d, near[1] + d, near[0] + d, near[1] - d].map((value) => value.toFixed(4)).join(','));
  }
  return parseNominatim(await fetchJson(`${EXACT_GEOCODER_URL}?${params}`, signal, EXACT_TIMEOUT_MS));
}

async function queryPhoton(text: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: text, limit: PHOTON_LIMIT, lang: 'fr' });
  if (near) {
    params.set('lon', near[0].toFixed(4));
    params.set('lat', near[1].toFixed(4));
  }
  return parsePhoton(await fetchJson(`${GEOCODER_URL}?${params}`, signal));
}

const mergePlaces = (...lists: Place[][]): Place[] => {
  const pool = new Map<string, Place>();
  for (const place of lists.flat()) if (!pool.has(place.id)) pool.set(place.id, place);
  return [...pool.values()];
};

// Photon, puis, si aucun nom ne correspond à la saisie (faute de frappe, mot inachevé, numéro ou pays en trop), quelques saisies voisines :
// les candidats sont réunis et classés par ressemblance avec ce qui a été tapé. Une erreur de la première requête est remontée à l'appelant.
async function searchPhoton(text: string, near: LngLat | null, signal: AbortSignal): Promise<Place[]> {
  const first = await queryPhoton(text, near, signal);
  const ranked = rankPlaces(text, first, near);
  if (ranked.some((place) => !place.approx)) return ranked.slice(0, MAX_RESULTS);

  const variants = await Promise.all(
    recoveryQueries(text).map(async (variant) => {
      try {
        return await queryPhoton(variant, near, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return [];
      }
    }),
  );
  return rankPlaces(text, mergePlaces(first, ...variants), near).slice(0, MAX_RESULTS);
}

export interface SearchOptions {
  // Interroge d'abord le service d'adresses exactes (demande explicite de l'utilisateur).
  exact?: boolean;
}

const OFFLINE_MESSAGE = "Recherche d'adresse indisponible : connexion Internet requise.";

// Lieux et adresses : Photon à chaque frappe (noms proches proposés en cas de faute) ; si Photon ne répond pas, ou sur demande, les adresses exactes de Nominatim ; en dernier recours, des villes.
export async function searchPlaces(query: string, near: LngLat | null, signal: AbortSignal, options: SearchOptions = {}): Promise<Place[]> {
  const text = query.trim().replace(/\s+/g, ' ');

  if (options.exact) {
    try {
      const places = await searchExact(text, near, signal);
      if (places.length > 0) return places;
    } catch (error) {
      if (signal.aborted) throw error;
      if (isOffline()) throw new GeocodingError(OFFLINE_MESSAGE);
    }
  }

  if (Date.now() >= photonPausedUntil) {
    try {
      return await searchPhoton(text, near, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      if (isOffline()) throw new GeocodingError(OFFLINE_MESSAGE);
      photonPausedUntil = Date.now() + PHOTON_PAUSE_MS;
    }
  }

  // Photon est muet : les adresses exactes viennent de Nominatim (une seule tentative par recherche).
  if (!options.exact) {
    try {
      const places = await searchExact(text, near, signal);
      if (places.length > 0) return places;
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }

  // Villes de secours : Open-Meteo accepte un nom inachevé, ce qui rattrape aussi une faute en fin de mot.
  const queryCities = async (name: string): Promise<Place[]> => {
    const params = new URLSearchParams({ name, count: '6', language: 'fr', format: 'json' });
    return parseFallback(await fetchJson(`${FALLBACK_GEOCODER_URL}?${params}`, signal));
  };
  let places: Place[];
  try {
    places = await queryCities(text);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new GeocodingError("Recherche d'adresse momentanément indisponible. Vérifiez la connexion et réessayez.");
  }
  let ranked = rankPlaces(text, places, near);
  // Ce service répertorie aussi des hameaux du monde entier : un nom identique très loin de la carte n'exclut pas une faute de frappe pour une commune voisine.
  if (!ranked.some((place) => !place.approx && (!near || haversineM(near, place.lngLat) < NEARBY_M))) {
    const variants = await Promise.all(
      recoveryQueries(text).map(async (variant) => {
        try {
          return await queryCities(variant);
        } catch (error) {
          if (signal.aborted) throw error;
          return [];
        }
      }),
    );
    ranked = rankPlaces(text, mergePlaces(places, ...variants), near);
  }
  if (ranked.length === 0) throw new GeocodingError("Services d'adresses indisponibles : la recherche de secours ne trouve que des villes. Essayez le nom d'une commune.");
  return ranked.slice(0, MAX_RESULTS);
}
