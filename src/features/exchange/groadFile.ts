import { KIND_INFO, DIFFICULTIES, type Rating, type TraceEvent } from '@/features/analysis/types';
import { IDENTITY_SYMBOLS, normalizeGlyph, type Identity } from '@/features/identity/identity';
import { POI_KINDS, type Poi } from '@/features/poi/poi';
import { computeTrackStats } from '@/features/recording/stats';
import type { Track, TrackAnalysis, TrackPoint } from '@/features/recording/types';
import { normalizeActivity } from '@/features/routes/activities';
import { computeStats } from '@/features/routes/stats';
import type { Route, StoredLeg } from '@/features/routes/types';
import { hasAvoid, normalizeAvoid } from '@/features/routing/avoid';
import { routePath } from '@/features/routing/path';
import type { RouterManeuver, SurfaceKind, SurfaceRun, SurfaceSplit } from '@/features/routing/types';
import { SURFACE_ORDER } from '@/features/routing/surfaces';
import { cumulativeM, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';

export const FILE_FORMAT = 'groad';
// Format de l'ancienne version (« OffRoad Nav »), toujours lisible.
const LEGACY_FILE_FORMAT = 'offroad-nav';
export const FILE_VERSION = 1;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_POINTS = 300_000;
const MAX_LOGO_CHARS = 80_000;

export type Shared = { kind: 'route'; route: Route } | { kind: 'track'; track: Track };

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

export function toGroadFile(item: Shared, now = Date.now()): string {
  return JSON.stringify({
    format: FILE_FORMAT,
    version: FILE_VERSION,
    kind: item.kind,
    exportedAt: now,
    ...(item.kind === 'route' ? { route: item.route } : { track: item.track }),
  });
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

export const MAX_NOTES_CHARS = 4000;
export const MAX_COMMENT_CHARS = 300;

// Commentaires du road book : clés simples (voir RoadbookRow.key), texte court.
function rbNotes(v: unknown): Record<string, string> | undefined {
  if (!isObject(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(v).slice(0, 1000)) {
    const comment = text(value, MAX_COMMENT_CHARS).trim();
    if (comment && /^[\w:.-]{1,60}$/.test(key) && key !== '__proto__') out[key] = comment;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const activityOf = (v: unknown) => (typeof v === 'string' ? normalizeActivity(v) : undefined);

function stepNames(v: unknown): (string | null)[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, 200).map((n) => (typeof n === 'string' && n.trim() ? n.trim().slice(0, 80) : null));
  return list.some((n) => n !== null) ? list : undefined;
}

function lngLat(v: unknown): LngLat | null {
  if (!Array.isArray(v) || v.length < 2 || !isNum(v[0]) || !isNum(v[1])) return null;
  if (Math.abs(v[0]) > 180 || Math.abs(v[1]) > 90) return null;
  return [v[0], v[1]];
}

function lngLats(v: unknown): LngLat[] {
  if (!Array.isArray(v)) return [];
  if (v.length > MAX_POINTS) throw new ImportError('Fichier trop volumineux.');
  const out: LngLat[] = [];
  for (const p of v) {
    const c = lngLat(p);
    if (c) out.push(c);
  }
  return out;
}

function identity(v: unknown): Identity | undefined {
  if (!isObject(v) || typeof v.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(v.color)) return undefined;
  const symbol = IDENTITY_SYMBOLS.find((s) => s.id === v.symbol)?.id ?? IDENTITY_SYMBOLS[0].id;
  const out: Identity = { color: v.color, symbol };
  const glyph = typeof v.glyph === 'string' ? normalizeGlyph(v.glyph) : undefined;
  if (glyph) out.glyph = glyph;
  // Un logo n'est accepté que sous la forme produite par l'application : petite image PNG intégrée.
  if (typeof v.logo === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v.logo) && v.logo.length <= MAX_LOGO_CHARS) out.logo = v.logo;
  return out;
}

const SURFACES: readonly SurfaceKind[] = SURFACE_ORDER;

// Répartition par type de voie : les trois types d'origine sont requis, les types plus fins sont repris s'ils sont valides.
function splitOf(v: unknown): SurfaceSplit | null {
  if (!isObject(v) || !isNum(v.road) || !isNum(v.track) || !isNum(v.path)) return null;
  const split: SurfaceSplit = { road: v.road, track: v.track, path: v.path };
  for (const kind of ['cobble', 'gravel', 'rough'] as const) {
    const value = v[kind];
    if (isNum(value) && value > 0) split[kind] = value;
  }
  return split;
}

function surface(v: unknown): SurfaceRun[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((run): SurfaceRun[] =>
    Array.isArray(run) && isNum(run[0]) && SURFACES.includes(run[1] as SurfaceKind) ? [[run[0], run[1] as SurfaceKind]] : [],
  );
}

function events(v: unknown): TraceEvent[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e): TraceEvent[] => {
    if (!isObject(e) || typeof e.kind !== 'string' || !(e.kind in KIND_INFO)) return [];
    const at = lngLat(e.lngLat);
    if (!at || ![1, 2, 3].includes(e.level as number) || !isNum(e.distanceM) || !isNum(e.lengthM)) return [];
    return [{ kind: e.kind as TraceEvent['kind'], level: e.level as TraceEvent['level'], distanceM: e.distanceM, lengthM: e.lengthM, lngLat: at, label: text(e.label, 120) }];
  });
}

function pois(v: unknown): Poi[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const list = v.flatMap((p, i): Poi[] => {
    if (!isObject(p)) return [];
    const at = lngLat(p.lngLat);
    if (!at) return [];
    const kind = POI_KINDS.find((k) => k === p.kind) ?? 'other';
    return [{ id: `poi-${i}`, kind, name: text(p.name, 80) || 'Point d’intérêt', lngLat: at, note: text(p.note, 300) || undefined, near: text(p.near, 160) || undefined }];
  });
  return list.length > 0 ? list : undefined;
}

function maneuvers(v: unknown, coords: LngLat[]): RouterManeuver[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_POINTS) return undefined;
  const cum = cumulativeM(coords);
  const total = cum.at(-1) ?? 0;
  const list: RouterManeuver[] = [];
  for (const raw of v) {
    if (!isObject(raw)) return undefined;
    const at = lngLat(raw.lngLat);
    if (!at || !isNum(raw.distanceM) || raw.distanceM < 0 || raw.distanceM > total + 1 ||
        !isNum(raw.command) || !Number.isInteger(raw.command) || raw.command < 1 || raw.command > 18 || raw.command === 12 ||
        !isNum(raw.exit) || !Number.isInteger(raw.exit) || Math.abs(raw.exit) > 30 ||
        !isNum(raw.angle) || Math.abs(raw.angle) > 360 ||
        haversineM(at, interpolateAlong(coords, cum, Math.min(raw.distanceM, total))) > 15) return undefined;
    list.push({ lngLat: at, distanceM: Math.min(raw.distanceM, total), command: raw.command, exit: raw.exit, angle: raw.angle });
  }
  return list.sort((first, second) => first.distanceM - second.distanceM);
}

function legs(v: unknown): StoredLeg[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const list: StoredLeg[] = [];
  for (const leg of v) {
    if (!isObject(leg)) return undefined;
    const coords = lngLats(leg.coords);
    if (coords.length < 2) return undefined;
    const split = splitOf(leg.split);
    const evts = events(leg.events);
    const turns = maneuvers(leg.maneuvers, coords);
    list.push({ coords, split, surface: surface(leg.surface), ...(evts.length > 0 ? { events: evts } : {}), ...(turns ? { maneuvers: turns } : {}) });
  }
  return list.length > 0 ? list : undefined;
}

const RATINGS: Rating[] = ['easy', 'medium', 'hard', 'extreme'];

function trackAnalysis(v: unknown): TrackAnalysis | undefined {
  if (!isObject(v) || !isNum(v.at) || !RATINGS.includes(v.rating as Rating)) return undefined;
  const split = splitOf(v.split);
  if (!split) return undefined;
  return {
    at: v.at,
    split,
    unknownM: isNum(v.unknownM) ? v.unknownM : 0,
    events: events(v.events),
    rating: v.rating as Rating,
    slopes: v.slopes === true,
  };
}

function cleanRoute(v: unknown, newId: () => string, now: number): Route {
  if (!isObject(v)) throw new ImportError('Parcours absent du fichier.');
  const activity = activityOf(v.activity);
  const points = lngLats(v.points);
  if (!activity || points.length < 2) throw new ImportError('Parcours invalide : véhicule ou points manquants.');

  const route: Route = {
    id: newId(),
    name: text(v.name, 80) || 'Parcours importé',
    activity,
    points,
    closed: v.closed === true && points.length >= 3,
    terrain: isNum(v.terrain) ? Math.min(100, Math.max(0, v.terrain)) : undefined,
    difficulty: DIFFICULTIES.find((d) => d === v.difficulty),
    avoid: hasAvoid(normalizeAvoid(v.avoid)) ? normalizeAvoid(v.avoid) : undefined,
    legs: legs(v.legs),
    events: Array.isArray(v.events) ? events(v.events) : undefined,
    rating: RATINGS.find((r) => r === v.rating),
    identity: identity(v.identity),
    pois: pois(v.pois),
    stepNames: stepNames(v.stepNames),
    notes: text(v.notes, MAX_NOTES_CHARS).trim() || undefined,
    rbNotes: rbNotes(v.rbNotes),
    stats: { distanceM: 0, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 0 },
    profile: null,
    createdAt: now,
    updatedAt: now,
  };

  if (isObject(v.profile) && isNum(v.profile.stepM) && v.profile.stepM > 0 && Array.isArray(v.profile.ele)) {
    const ele = v.profile.ele.filter(isNum);
    if (ele.length === v.profile.ele.length && ele.length >= 2) route.profile = { stepM: v.profile.stepM, ele };
  }
  // Les statistiques sont recalculées plutôt que reprises du fichier.
  route.stats = computeStats(routePath(route), activity, route.profile?.ele ?? null);
  return route;
}

function cleanTrack(v: unknown, newId: () => string, now: number): Track {
  if (!isObject(v)) throw new ImportError('Trace absente du fichier.');
  const activity = activityOf(v.activity);
  if (!activity || !Array.isArray(v.points) || v.points.length < 2) throw new ImportError('Trace invalide : véhicule ou points manquants.');
  if (v.points.length > MAX_POINTS) throw new ImportError('Fichier trop volumineux.');

  const points: TrackPoint[] = [];
  for (const p of v.points) {
    const at = lngLat(p);
    const arr = p as unknown[];
    if (!at || !isNum(arr[3])) continue;
    points.push([at[0], at[1], isNum(arr[2]) ? arr[2] : null, arr[3]]);
  }
  if (points.length < 2) throw new ImportError('Trace invalide : points illisibles.');
  const breaks = (Array.isArray(v.breaks) ? v.breaks : []).filter((b): b is number => Number.isInteger(b) && b > 0 && b < points.length);

  return {
    id: newId(),
    name: text(v.name, 80) || 'Trace importée',
    activity,
    points,
    breaks,
    stats: computeTrackStats(points, breaks),
    identity: identity(v.identity),
    notes: text(v.notes, MAX_NOTES_CHARS).trim() || undefined,
    analysis: trackAnalysis(v.analysis),
    startedAt: isNum(v.startedAt) ? v.startedAt : points[0][3],
    createdAt: now,
    updatedAt: now,
  };
}

// Relit un fichier produit par « Exporter pour un autre utilisateur » : tout est contrôlé, rien n'est exécuté ni repris tel quel.
export function parseGroadFile(content: string, newId: () => string, now = Date.now()): Shared {
  if (content.length > MAX_FILE_BYTES) throw new ImportError('Fichier trop volumineux.');
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new ImportError("Ce fichier n'est pas un parcours Groad.");
  }
  if (!isObject(json) || (json.format !== FILE_FORMAT && json.format !== LEGACY_FILE_FORMAT)) throw new ImportError("Ce fichier n'est pas un parcours Groad.");
  if (json.version !== FILE_VERSION) throw new ImportError('Version de fichier non prise en charge : mettez l’application à jour.');
  if (json.kind === 'route') return { kind: 'route', route: cleanRoute(json.route, newId, now) };
  if (json.kind === 'track') return { kind: 'track', track: cleanTrack(json.track, newId, now) };
  throw new ImportError('Type de fichier inconnu.');
}

const SAFE_ID = /^[\w-]{1,80}$/;

export const isSafeId = (v: unknown): v is string => typeof v === 'string' && SAFE_ID.test(v);

// Parcours d'une sauvegarde : même validation qu'à l'import, mais identifiant et dates d'origine conservés.
export function restoreRoute(v: unknown): Route {
  if (!isObject(v) || !isSafeId(v.id)) throw new ImportError('Identifiant de parcours invalide.');
  const id = v.id;
  const route = cleanRoute(v, () => id, Date.now());
  if (isNum(v.createdAt)) route.createdAt = v.createdAt;
  if (isNum(v.updatedAt)) route.updatedAt = v.updatedAt;
  return route;
}

export function restoreTrack(v: unknown): Track {
  if (!isObject(v) || !isSafeId(v.id)) throw new ImportError('Identifiant de trace invalide.');
  const id = v.id;
  const track = cleanTrack(v, () => id, Date.now());
  if (isNum(v.createdAt)) track.createdAt = v.createdAt;
  if (isNum(v.updatedAt)) track.updatedAt = v.updatedAt;
  if (isSafeId(v.vehicleId)) track.vehicleId = v.vehicleId;
  return track;
}

export { isNum, isObject, lngLat as parseLngLat, text as clipText, cleanRoute as parseRoute };

