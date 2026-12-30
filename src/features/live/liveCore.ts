import type { Fix } from '@/features/gps/gpsStore';
import { simplifyLine } from '@/features/navigation/path';
import { haversineM, type LngLat } from '@/lib/geo';

// Identifiant public d'un partage : 16 octets aléatoires en base64url. Il sert de lien secret : qui le connaît voit la position.
export const LIVE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
export const NAME_MAX = 60;
export const MAX_ROUTE_POINTS = 300;
// Position envoyée toutes les 10 s en mouvement, toutes les 30 s à l'arrêt.
export const SEND_EVERY_MS = 10_000;
export const IDLE_SEND_EVERY_MS = 30_000;
const IDLE_SPEED_MS = 0.7;
const IDLE_MOVE_M = 15;

export interface LivePosition {
  lng: number;
  lat: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  // Heure de la mesure sur l'appareil qui partage (ms).
  at: number;
}

// Ce que voit la personne qui suit : le serveur renvoie aussi son heure pour mesurer l'âge de la position sans dépendre de l'horloge du lecteur.
export interface LiveSnapshot {
  name: string;
  route: LngLat[] | null;
  position: LivePosition | null;
  // Heure de retour annoncée par la personne suivie (ms), pour signaler un retard même si son téléphone ne répond plus ; null sans minuterie.
  returnBy: number | null;
  ended: boolean;
  startedAt: number;
  updatedAt: number | null;
  now: number;
}

const round = (value: number, decimals: number): number => {
  const k = 10 ** decimals;
  return Math.round(value * k) / k;
};

// Environ 1 m de résolution, assez pour suivre sans transmettre plus que nécessaire.
export function positionOf(fix: Fix, speedMs: number | null, heading: number | null): LivePosition {
  return {
    lng: round(fix.lng, 5),
    lat: round(fix.lat, 5),
    accuracy: Math.max(0, Math.round(fix.accuracy)),
    speed: speedMs === null ? null : round(Math.max(0, speedMs), 1),
    heading: heading === null ? null : Math.round(((heading % 360) + 360) % 360),
    at: fix.timestamp,
  };
}

export interface LastSent {
  at: number;
  lng: number;
  lat: number;
}

// Envoie plus souvent en mouvement qu'à l'arrêt, pour ménager batterie et données.
export function shouldSend(last: LastSent | null, now: number, position: LivePosition, slow = false): boolean {
  if (!last) return true;
  const moving = (position.speed ?? 0) >= IDLE_SPEED_MS || haversineM([last.lng, last.lat], [position.lng, position.lat]) >= IDLE_MOVE_M;
  return now - last.at >= (moving ? SEND_EVERY_MS : IDLE_SEND_EVERY_MS) * (slow ? 2 : 1);
}

// Tracé à suivre réduit à quelques centaines de points (tolérance doublée jusqu'à y arriver), à 1 m près.
export function fitRoute(coords: LngLat[], maxPoints = MAX_ROUTE_POINTS): LngLat[] {
  if (coords.length < 2) return [];
  let tolerance = 5;
  let line = simplifyLine(coords, tolerance);
  while (line.length > maxPoints && tolerance < 100_000) {
    tolerance *= 2;
    line = simplifyLine(coords, tolerance);
  }
  return line.map(([lng, lat]) => [round(lng, 5), round(lat, 5)]);
}

export const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);

export function idFromHash(hash: string): string | null {
  const id = hash.replace(/^#/, '');
  return LIVE_ID_PATTERN.test(id) ? id : null;
}

export const GROUP_MAX = 10;

// Identifiants d'un lien de groupe (#a,b,c) : distincts, bien formés, au plus GROUP_MAX ; vide si l'un d'eux est invalide.
export function idsFromHash(hash: string): string[] {
  const ids = hash.replace(/^#/, '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0 || ids.length > GROUP_MAX || new Set(ids).size !== ids.length) return [];
  return ids.every((id) => LIVE_ID_PATTERN.test(id)) ? ids : [];
}

// Identifiants lus dans un texte collé : lien de suivi (un ou plusieurs), ou identifiants nus séparés par des virgules, des espaces ou des lignes.
export function idsFromText(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/live\.html#([A-Za-z0-9_,-]+)/g)) found.push(...idsFromHash(match[1] ?? ''));
  if (found.length === 0) for (const word of text.split(/[\s,;]+/)) if (LIVE_ID_PATTERN.test(word)) found.push(word);
  return [...new Set(found)].slice(0, GROUP_MAX);
}

// Lien à envoyer : la page de suivi est autonome (live.html), l'identifiant est dans le fragment et n'arrive donc pas dans les journaux de l'hébergeur.
export const viewerUrl = (origin: string, base: string, id: string): string => `${origin}${base}live.html#${id}`;

export function ageText(ageMs: number): string {
  const s = Math.max(0, Math.round(ageMs / 1000));
  if (s < 5) return "à l'instant";
  if (s < 60) return `il y a ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  return `il y a ${h} h${m % 60 > 0 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const inRange = (lng: unknown, lat: unknown): boolean => isNum(lng) && isNum(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;

function parsePosition(v: unknown): LivePosition | null {
  if (!isObject(v) || !inRange(v.lng, v.lat) || !isNum(v.at)) return null;
  return {
    lng: v.lng as number,
    lat: v.lat as number,
    accuracy: isNum(v.accuracy) ? Math.max(0, v.accuracy) : 0,
    speed: isNum(v.speed) ? Math.max(0, v.speed) : null,
    heading: isNum(v.heading) ? v.heading : null,
    at: v.at,
  };
}

function parseRoute(v: unknown): LngLat[] | null {
  if (!Array.isArray(v) || v.length < 2 || v.length > 1000) return null;
  const out: LngLat[] = [];
  for (const point of v) {
    if (!Array.isArray(point) || !inRange(point[0], point[1])) return null;
    out.push([point[0] as number, point[1] as number]);
  }
  return out;
}

// La réponse du serveur est une donnée extérieure : tout ce qui n'a pas la bonne forme est écarté plutôt que dessiné.
export function parseSnapshot(json: unknown): LiveSnapshot | null {
  if (!isObject(json) || !isNum(json.now) || !isNum(json.startedAt)) return null;
  return {
    name: typeof json.name === 'string' ? cleanName(json.name) : '',
    route: parseRoute(json.route),
    position: parsePosition(json.position),
    returnBy: isNum(json.returnBy) ? json.returnBy : null,
    ended: json.ended === true,
    startedAt: json.startedAt,
    updatedAt: isNum(json.updatedAt) ? json.updatedAt : null,
    now: json.now,
  };
}

export interface Created {
  id: string;
  key: string;
}

// Réponse de /live?ids=… : un instantané par identifiant demandé, null pour un partage inconnu ou terminé.
export function parseGroup(json: unknown, ids: string[]): Record<string, LiveSnapshot | null> | null {
  if (!isObject(json) || !isObject(json.shares)) return null;
  const out: Record<string, LiveSnapshot | null> = {};
  for (const id of ids) out[id] = parseSnapshot(json.shares[id]);
  return out;
}

export function parseCreated(json: unknown): Created | null {
  if (!isObject(json) || typeof json.id !== 'string' || typeof json.key !== 'string') return null;
  if (!LIVE_ID_PATTERN.test(json.id) || json.key.length < 16 || json.key.length > 128 || !/^[\w-]+$/.test(json.key)) return null;
  return { id: json.id, key: json.key };
}
