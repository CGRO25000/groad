import { randomBytes } from 'node:crypto';
import { bearer, error, isNum, isObject, json, type ApiRequest, type ApiResponse } from './http.js';
import { sameHash, sha256, type DocStore } from './store.js';

export const LIVE_ID = /^[A-Za-z0-9_-]{22}$/;
export const NAME_MAX = 60;
export const ROUTE_MAX_POINTS = 1000;
export const BODY_MAX_BYTES = 64 * 1024;
export const GROUP_MAX = 10;
// Une mise à jour par partage toutes les 2 s au plus.
export const MIN_WRITE_GAP_MS = 2_000;
// Effacé au plus tard 12 h après la dernière mise à jour, 24 h après le début, et 1 h après l'arrêt.
export const IDLE_TTL_MS = 12 * 3_600_000;
export const MAX_SESSION_MS = 24 * 3_600_000;
export const ENDED_TTL_MS = 3_600_000;
const RETURN_BY_SPAN_MS = 7 * 24 * 3_600_000;
const POSITION_SKEW_MS = 24 * 3_600_000;

type Point = [number, number];

export interface LivePosition {
  lng: number;
  lat: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  at: number;
}

interface LiveDoc {
  keyHash: string;
  name: string;
  route: Point[] | null;
  position: LivePosition | null;
  returnBy: number | null;
  startedAt: number;
  updatedAt: number | null;
  endedAt: number | null;
  lastWriteAt: number;
  expiresAt: number;
}

export interface LiveSnapshot {
  name: string;
  route: Point[] | null;
  position: LivePosition | null;
  returnBy: number | null;
  ended: boolean;
  startedAt: number;
  updatedAt: number | null;
  now: number;
}

const docKey = (id: string) => `live/${id}`;
const inRange = (lng: unknown, lat: unknown): boolean => isNum(lng) && isNum(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;
const round = (value: number, decimals: number): number => Math.round(value * 10 ** decimals) / 10 ** decimals;

export function cleanName(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  return value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
}

export function parseRoute(value: unknown): Point[] | null | undefined {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.length < 2 || value.length > ROUTE_MAX_POINTS) return undefined;
  const route: Point[] = [];
  for (const point of value) {
    if (!Array.isArray(point) || !inRange(point[0], point[1])) return undefined;
    route.push([round(point[0] as number, 5), round(point[1] as number, 5)]);
  }
  return route;
}

export function parsePosition(value: unknown, now: number): LivePosition | null {
  if (!isObject(value) || !inRange(value.lng, value.lat) || !isNum(value.at)) return null;
  if (Math.abs(value.at - now) > POSITION_SKEW_MS) return null;
  const accuracy = value.accuracy === undefined ? 0 : value.accuracy;
  const speed = value.speed === undefined || value.speed === null ? null : value.speed;
  const heading = value.heading === undefined || value.heading === null ? null : value.heading;
  if (!isNum(accuracy) || accuracy < 0 || accuracy > 100_000) return null;
  if (speed !== null && (!isNum(speed) || speed < 0 || speed > 200)) return null;
  if (heading !== null && (!isNum(heading) || heading < 0 || heading > 360)) return null;
  return {
    lng: round(value.lng as number, 5),
    lat: round(value.lat as number, 5),
    accuracy: Math.round(accuracy),
    speed: speed === null ? null : round(speed, 1),
    heading: heading === null ? null : Math.round(heading),
    at: Math.round(value.at),
  };
}

// Heure de retour annoncée : undefined si le champ est absent, null pour l'effacer, nombre sinon ; false si la valeur est invalide.
export function parseReturnBy(value: unknown, now: number): number | null | undefined | false {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (!isNum(value) || Math.abs(value - now) > RETURN_BY_SPAN_MS) return false;
  return Math.round(value);
}

function tooBig(req: ApiRequest): ApiResponse | null {
  if (req.bodyBytes > BODY_MAX_BYTES) return error(413, 'Requête trop volumineuse.');
  return null;
}

export async function createLive(store: DocStore, req: ApiRequest, now: number): Promise<ApiResponse> {
  const big = tooBig(req);
  if (big) return big;
  const body = isObject(req.body) ? req.body : {};
  const name = cleanName(body.name);
  const route = parseRoute(body.route);
  const returnBy = parseReturnBy(body.returnBy, now);
  if (name === null || route === undefined || returnBy === false) return error(400, 'Requête invalide.');

  const id = randomBytes(16).toString('base64url');
  const key = randomBytes(24).toString('base64url');
  const doc: LiveDoc = {
    keyHash: sha256(key),
    name,
    route,
    position: null,
    returnBy: returnBy ?? null,
    startedAt: now,
    updatedAt: null,
    endedAt: null,
    lastWriteAt: 0,
    expiresAt: now + IDLE_TTL_MS,
  };
  await store.put(docKey(id), doc);
  return json(201, { id, key });
}

// Document vivant et clé acceptée, ou la réponse d'erreur à renvoyer.
async function authorize(store: DocStore, req: ApiRequest, now: number): Promise<{ doc: LiveDoc; id: string } | ApiResponse> {
  const id = req.id;
  if (!id || !LIVE_ID.test(id)) return error(404, 'Partage inconnu.');
  const key = bearer(req.headers);
  if (!key) return error(401, 'Clé manquante.');
  const doc = await store.get<LiveDoc>(docKey(id));
  if (!doc || isExpired(doc, now)) {
    if (doc) await store.delete(docKey(id));
    return error(404, 'Partage inconnu ou terminé.');
  }
  if (!sameHash(doc.keyHash, sha256(key)) || doc.endedAt !== null) return error(403, 'Clé invalide ou partage terminé.');
  return { doc, id };
}

const isExpired = (doc: LiveDoc, now: number): boolean => now > doc.expiresAt || now - doc.startedAt > MAX_SESSION_MS + ENDED_TTL_MS;

export async function updateLive(store: DocStore, req: ApiRequest, now: number): Promise<ApiResponse> {
  const big = tooBig(req);
  if (big) return big;
  const auth = await authorize(store, req, now);
  if ('status' in auth) return auth;
  const { doc, id } = auth;
  if (now - doc.lastWriteAt < MIN_WRITE_GAP_MS) return error(429, 'Trop de mises à jour.');
  if (!isObject(req.body)) return error(400, 'Requête invalide.');
  const position = parsePosition(req.body.position, now);
  if (!position) return error(400, 'Position invalide.');
  const route = 'route' in req.body ? parseRoute(req.body.route) : undefined;
  const returnBy = parseReturnBy(req.body.returnBy, now);
  if ((route === undefined && 'route' in req.body && req.body.route !== undefined) || returnBy === false) return error(400, 'Requête invalide.');

  doc.position = position;
  doc.updatedAt = now;
  doc.lastWriteAt = now;
  doc.expiresAt = now + IDLE_TTL_MS;
  if ('route' in req.body) doc.route = route ?? null;
  if (returnBy !== undefined) doc.returnBy = returnBy;
  await store.put(docKey(id), doc);
  return json(204);
}

export async function endLive(store: DocStore, req: ApiRequest, now: number): Promise<ApiResponse> {
  const auth = await authorize(store, req, now);
  if ('status' in auth) return auth;
  const { doc, id } = auth;
  // La position est effacée tout de suite ; le document reste une heure pour que le lecteur voie « partage terminé ».
  doc.position = null;
  doc.route = null;
  doc.endedAt = now;
  doc.expiresAt = now + ENDED_TTL_MS;
  await store.put(docKey(id), doc);
  return json(204);
}

async function snapshotOf(store: DocStore, id: string, now: number): Promise<LiveSnapshot | null> {
  if (!LIVE_ID.test(id)) return null;
  const doc = await store.get<LiveDoc>(docKey(id));
  if (!doc) return null;
  if (isExpired(doc, now)) {
    await store.delete(docKey(id));
    return null;
  }
  return {
    name: doc.name,
    route: doc.route,
    position: doc.position,
    returnBy: doc.returnBy,
    ended: doc.endedAt !== null,
    startedAt: doc.startedAt,
    updatedAt: doc.updatedAt,
    now,
  };
}

export async function readLive(store: DocStore, req: ApiRequest, now: number): Promise<ApiResponse> {
  if (req.id) {
    const snapshot = await snapshotOf(store, req.id, now);
    return snapshot ? json(200, snapshot) : error(404, 'Partage inconnu ou terminé.');
  }
  // Plusieurs partages d'un coup (sortie de groupe) : /live?ids=a,b,c
  const ids = (req.query['ids'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0 || ids.length > GROUP_MAX || new Set(ids).size !== ids.length || !ids.every((id) => LIVE_ID.test(id))) {
    return error(400, `Donnez entre 1 et ${GROUP_MAX} identifiants distincts.`);
  }
  const shares: Record<string, LiveSnapshot | null> = {};
  for (const id of ids) shares[id] = await snapshotOf(store, id, now);
  return json(200, { now, shares });
}

export async function handleLive(store: DocStore, req: ApiRequest, now = Date.now()): Promise<ApiResponse> {
  switch (req.method) {
    case 'POST':
      return req.id ? error(405, 'Méthode non autorisée.') : createLive(store, req, now);
    case 'PUT':
      return req.id ? updateLive(store, req, now) : error(405, 'Méthode non autorisée.');
    case 'DELETE':
      return req.id ? endLive(store, req, now) : error(405, 'Méthode non autorisée.');
    case 'GET':
      return readLive(store, req, now);
    default:
      return error(405, 'Méthode non autorisée.');
  }
}
