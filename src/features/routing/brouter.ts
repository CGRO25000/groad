import { assessNode, assessWay, classifyWayTags, parseTagString } from '@/features/analysis/osmTags';
import { mergeRuns, type Run } from '@/features/analysis/events';
import { onlineFetch } from '@/features/offline/offlineMode';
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

// Les profils personnalisés sont envoyés une seule fois par session et par serveur.
const uploads = new Map<string, Promise<string>>();

async function uploadProfile(baseUrl: string, text: string): Promise<string> {
  let res: Response;
  try {
    res = await onlineFetch(`${baseUrl}/profile`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: text });
  } catch {
    throw new RoutingError('network', NETWORK_MESSAGE);
  }
  const json = (await res.json().catch(() => null)) as { profileid?: string; error?: string } | null;
  if (!res.ok || !json?.profileid || json.error) {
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

export async function fetchLeg(
  from: LngLat,
  to: LngLat,
  spec: ProfileSpec,
  routerUrl: string,
  signal: AbortSignal,
  activity: Activity = '4x4',
): Promise<RoutedLeg> {
  const baseUrl = normalizeRouterUrl(routerUrl);

  for (let attempt = 0; ; attempt++) {
    const id = await profileId(baseUrl, spec);
    const url = `${baseUrl}?lonlats=${from[0]},${from[1]}|${to[0]},${to[1]}&profile=${encodeURIComponent(id)}&alternativeidx=0&format=geojson&turnInstructionMode=2`;

    let res: Response;
    try {
      res = await onlineFetch(url, { signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new RoutingError('network', NETWORK_MESSAGE);
    }
    if (res.ok) return parseBrouterGeoJson(await res.json(), activity);

    const body = await res.text();
    // Le serveur a pu oublier le profil envoyé : on le renvoie une fois.
    if (attempt === 0 && 'custom' in spec && /profile/i.test(body)) {
      uploads.delete(`${baseUrl}|${spec.key}`);
      continue;
    }
    throw toRoutingError(res.status, body);
  }
}
