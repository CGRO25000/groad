import { assessNode, assessWay, classifyWayTags, parseTagString } from '@/features/analysis/osmTags';
import { mergeRuns, type Run } from '@/features/analysis/events';
import { isOffline, onlineFetch } from '@/features/offline/offlineMode';
import type { Activity } from '@/features/routes/types';
import { cumulativeM, type LngLat } from '@/lib/geo';
import type { ProfileSpec } from './profiles';
import { addToSplit, emptySplit, splitTotalM } from './surfaces';
import type { RoutedLeg, RouterManeuver, SurfaceRun, SurfaceSplit } from './types';

export { classifyWayTags };

export const DEFAULT_ROUTER_URL = 'https://brouter.de/brouter';

export type RoutingFailure = 'network' | 'no-route' | 'server';

export class RoutingError extends Error {
  readonly kind: RoutingFailure;
  constructor(kind: RoutingFailure, message: string) {
    super(message);
    this.name = 'RoutingError';
    this.kind = kind;
  }
}

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

interface BrouterFeature {
  geometry?: { type?: string; coordinates?: number[][] };
  properties?: { 'track-length'?: string | number; messages?: string[][]; voicehints?: unknown };
}

// Ligne de route, répartition par type de voie et passages notables, depuis la réponse GeoJSON de BRouter.
export function parseBrouterGeoJson(json: unknown, activity: Activity = '4x4'): RoutedLeg {
  const feature = (json as { features?: BrouterFeature[] } | null)?.features?.[0];
  const raw = feature?.geometry?.type === 'LineString' ? feature.geometry.coordinates : undefined;
  if (!raw || raw.length < 2) throw new RoutingError('no-route', 'Aucun chemin trouvé entre ces points.');

  const coords: LngLat[] = [];
  const coordIndexes: number[] = [];
  for (const [lng, lat] of raw) {
    const point: LngLat = [round5(lng), round5(lat)];
    const last = coords[coords.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) coords.push(point);
    coordIndexes.push(coords.length - 1);
  }

  const maneuvers: RouterManeuver[] = [];
  const distances = cumulativeM(coords);
  let validHints = Array.isArray(feature?.properties?.voicehints);
  if (Array.isArray(feature?.properties?.voicehints)) {
    for (const hint of feature.properties.voicehints) {
      if (!Array.isArray(hint)) { validHints = false; break; }
      const [index, command, exit, , angle] = hint;
      if (!Number.isInteger(index) || index < 0 || index >= raw.length || !Number.isInteger(command) || command < 1 || command > 18 || command === 12 || !Number.isInteger(exit) || Math.abs(exit) > 30 || typeof angle !== 'number' || !Number.isFinite(angle) || Math.abs(angle) > 360) { validHints = false; break; }
      const point = raw[index];
      if (!point || typeof point[0] !== 'number' || typeof point[1] !== 'number' || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) { validHints = false; break; }
      maneuvers.push({ lngLat: [round5(point[0]), round5(point[1])], distanceM: distances[coordIndexes[index]], command, exit, angle });
    }
  }
  maneuvers.sort((first, second) => first.distanceM - second.distanceM);

  // Première ligne = en-têtes ; colonnes : 0-1 position (micro-degrés) de la fin du tronçon, 3 distance (m), 9 tags de la voie, 10 tags du nœud.
  const split: SurfaceSplit = emptySplit();
  const surface: SurfaceRun[] = [];
  const runs: Run[] = [];
  let walked = 0;
  let previous: LngLat = coords[0];
  for (const row of feature?.properties?.messages?.slice(1) ?? []) {
    const distance = Number(row[3]);
    if (!Number.isFinite(distance)) continue;
    const lng = Number(row[0]) / 1e6;
    const lat = Number(row[1]) / 1e6;
    const end: LngLat = Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : previous;

    const wayTags = row[9] ?? '';
    const kind = classifyWayTags(wayTags);
    addToSplit(split, kind, distance);
    if (surface.length === 0 || surface[surface.length - 1][1] !== kind) surface.push([Math.round(walked), kind]);

    const wayFindings = assessWay(parseTagString(wayTags), activity);
    if (wayFindings.length > 0) {
      const middle: LngLat = [(previous[0] + end[0]) / 2, (previous[1] + end[1]) / 2];
      runs.push({ fromM: walked, toM: walked + distance, at: middle, findings: wayFindings });
    }
    const nodeFindings = assessNode(parseTagString(row[10] ?? ''), activity);
    if (nodeFindings.length > 0) runs.push({ fromM: walked + distance, toM: walked + distance, at: end, findings: nodeFindings });

    walked += distance;
    previous = end;
  }
  const total = splitTotalM(split);
  const distanceM = Number(feature?.properties?.['track-length']) || total;
  return { coords, distanceM, split, surface, events: mergeRuns(runs), ...(validHints ? { maneuvers } : {}) };
}

function toRoutingError(status: number, body: string): RoutingError {
  const text = body.trim().slice(0, 160);
  if (/not mapped|no track found|island|datafile|too far/i.test(text)) {
    return new RoutingError('no-route', 'Aucun chemin trouvé entre ces points pour ce véhicule.');
  }
  return new RoutingError('server', `Le serveur d'itinéraire a refusé la demande (${status}). ${text}`.trim());
}

const NETWORK_MESSAGE = "Serveur d'itinéraire injoignable : le calcul automatique demande une connexion Internet.";
const TIMEOUT_MESSAGE = "Le serveur d'itinéraire met trop de temps à répondre : réessayez dans un instant.";

// Une requête sans réponse au-delà est abandonnée (et rejouée une fois) : un serveur muet ne doit pas bloquer le calcul.
export const ROUTER_TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 500;
const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const CACHE_LIMIT = 80;

interface Reply {
  ok: boolean;
  status: number;
  body: string;
}

// Envoie la requête et lit sa réponse entière, le tout dans le délai imparti ; un échec réseau ou un dépassement donne une RoutingError « network ».
async function send(url: string, init: RequestInit, signal: AbortSignal, timeoutMs: number): Promise<Reply> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const res = await onlineFetch(url, { ...init, signal: controller.signal });
    return { ok: res.ok, status: res.status, body: await res.text() };
  } catch (error) {
    if (signal.aborted) throw error;
    throw new RoutingError('network', controller.signal.aborted ? TIMEOUT_MESSAGE : NETWORK_MESSAGE);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

// Les profils personnalisés sont envoyés une seule fois par session et par serveur.
const uploads = new Map<string, Promise<string>>();

async function uploadProfile(baseUrl: string, text: string): Promise<string> {
  const reply = await send(`${baseUrl}/profile`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: text }, new AbortController().signal, ROUTER_TIMEOUT_MS);
  let json: { profileid?: string; error?: string } | null = null;
  try {
    json = JSON.parse(reply.body) as { profileid?: string; error?: string } | null;
  } catch {
    json = null;
  }
  if (!reply.ok || !json?.profileid || json.error) {
    throw new RoutingError('server', `Profil de routage refusé par le serveur. ${json?.error ?? ''}`.trim());
  }
  return json.profileid;
}

function profileId(baseUrl: string, spec: ProfileSpec): Promise<string> {
  if ('builtin' in spec) return Promise.resolve(spec.builtin);
  const cacheKey = `${baseUrl}|${spec.key}`;
  let pending = uploads.get(cacheKey);
  if (!pending) {
    pending = uploadProfile(baseUrl, spec.custom.text);
    pending.catch(() => uploads.delete(cacheKey));
    uploads.set(cacheKey, pending);
  }
  return pending;
}

export const normalizeRouterUrl = (url: string): string => url.trim().replace(/\/+$/, '');

export function isValidRouterUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url.trim());
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

// Envoie à l'avance le profil personnalisé : le premier calcul n'attend plus cet aller-retour. Ne transmet aucune donnée de l'utilisateur.
export function warmProfile(spec: ProfileSpec, routerUrl: string): void {
  if ('builtin' in spec || isOffline()) return;
  profileId(normalizeRouterUrl(routerUrl), spec).catch(() => undefined);
}

// Itinéraires déjà calculés pendant cette session (annuler, rétablir, revenir à un réglage précédent : réponse immédiate).
const legCache = new Map<string, RoutedLeg>();

export function clearLegCache(): void {
  legCache.clear();
}

export interface Nogo {
  lngLat: LngLat;
  radiusM: number;
}

export interface FetchLegOptions {
  timeoutMs?: number;
  // Nouvelles tentatives après une panne réseau, un dépassement de délai ou un serveur surchargé.
  retries?: number;
  // Zones interdites au tracé (cercles) : sert à ne pas repasser par une route déjà empruntée.
  nogos?: Nogo[];
}

const nogoParam = (nogos: Nogo[]): string => nogos.map((n) => `${round5(n.lngLat[0])},${round5(n.lngLat[1])},${Math.round(n.radiusM)}`).join('|');

export async function fetchLeg(
  from: LngLat,
  to: LngLat,
  spec: ProfileSpec,
  routerUrl: string,
  signal: AbortSignal,
  activity: Activity = '4x4',
  options: FetchLegOptions = {},
): Promise<RoutedLeg> {
  const baseUrl = normalizeRouterUrl(routerUrl);
  const lonlats = `${round5(from[0])},${round5(from[1])}|${round5(to[0])},${round5(to[1])}`;
  const nogos = options.nogos && options.nogos.length > 0 ? nogoParam(options.nogos) : '';
  const cacheKey = `${baseUrl}|${spec.key}|${activity}|${lonlats}${nogos ? `|!${nogos}` : ''}`;
  const cached = legCache.get(cacheKey);
  if (cached) {
    legCache.delete(cacheKey);
    legCache.set(cacheKey, cached);
    return cached;
  }

  const timeoutMs = options.timeoutMs ?? ROUTER_TIMEOUT_MS;
  const retries = options.retries ?? 1;
  let failures = 0;
  let profileResent = false;

  for (;;) {
    let reply: Reply;
    try {
      const id = await profileId(baseUrl, spec);
      const url = `${baseUrl}?lonlats=${lonlats}&profile=${encodeURIComponent(id)}&alternativeidx=0&format=geojson&turnInstructionMode=2${nogos ? `&nogos=${nogos}` : ''}`;
      reply = await send(url, {}, signal, timeoutMs);
    } catch (error) {
      if (!signal.aborted && error instanceof RoutingError && error.kind === 'network' && failures < retries) {
        failures++;
        await pause(RETRY_DELAY_MS, signal);
        continue;
      }
      throw error;
    }

    if (reply.ok) {
      let json: unknown;
      try {
        json = JSON.parse(reply.body);
      } catch {
        throw new RoutingError('server', "Réponse illisible du serveur d'itinéraire.");
      }
      const leg = parseBrouterGeoJson(json, activity);
      legCache.set(cacheKey, leg);
      if (legCache.size > CACHE_LIMIT) legCache.delete(legCache.keys().next().value as string);
      return leg;
    }

    // Le serveur a pu oublier le profil envoyé : on le renvoie une fois.
    if (!profileResent && 'custom' in spec && /profile/i.test(reply.body)) {
      profileResent = true;
      uploads.delete(`${baseUrl}|${spec.key}`);
      continue;
    }
    if (RETRY_STATUSES.has(reply.status) && failures < retries) {
      failures++;
      await pause(RETRY_DELAY_MS, signal);
      continue;
    }
    throw toRoutingError(reply.status, reply.body);
  }
}
