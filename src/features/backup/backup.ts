import { countryOf } from '@/features/country/countries';
import {
  clipText,
  isNum,
  isObject,
  isSafeId,
  parseLngLat,
  restoreRoute,
  restoreTrack,
} from '@/features/exchange/groadFile';
import { DEFAULT_ICON, MAX_YEAR, MIN_YEAR, VEHICLE_ICONS, useGarageStore, type Vehicle } from '@/features/garage/garageStore';
import type { Feedback } from '@/features/calibration/calibration';
import { useCalibrationStore } from '@/features/calibration/calibrationStore';
import type { Photo } from '@/features/photos/types';
import { sanitizeMark, type Mark } from '@/features/marks/marks';
import { sanitizeMaintenance } from '@/features/stats/maintenance';
import type { Track } from '@/features/recording/types';
import { normalizeActivity } from '@/features/routes/activities';
import { useRoutesStore } from '@/features/routes/routesStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import type { Route } from '@/features/routes/types';
import { isValidRouterUrl, normalizeRouterUrl } from '@/features/routing/brouter';
import { OFF_ROUTE_CHOICES, RECORD_STEP_CHOICES, REROUTE_MODES, useSettingsStore } from '@/features/settings/settingsStore';
import { THEMES } from '@/features/settings/theme';
import { sanitizeTrip as parseTrip } from '@/features/trips/sanitize';
import type { Trip } from '@/features/trips/types';
import { BACKUP_FORMAT, BACKUP_VERSION, BackupError, MAX_BACKUP_FILE_BYTES, isBackupFormat } from './format';

export { BACKUP_FORMAT, BACKUP_VERSION, BackupError, MAX_BACKUP_FILE_BYTES };

// Limites de lecture : une sauvegarde reçue n'est pas fiable (taille décompressée, nombre d'éléments, taille d'une photo).
const MAX_BACKUP_TEXT_BYTES = 420 * 1024 * 1024;
const MAX_ITEMS = 5000;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const DEFAULT_VEHICLE_COLOR = '#3b82f6';

type SettingsState = ReturnType<typeof useSettingsStore.getState>;

// Réglages sauvegardés. Les autorisations d'envoi de données (itinéraire, adresses, analyse, météo) n'en font jamais partie :
// elles se redonnent sur l'appareil qui restaure.
export type SettingsSnapshot = Partial<
  Pick<
    SettingsState,
    | 'theme'
    | 'gloveMode'
    | 'systemTextSize'
    | 'keepAwake'
    | 'routerUrl'
    | 'offRouteM'
    | 'recordStepM'
    | 'navVoice'
    | 'navVibrate'
    | 'nav3d'
    | 'tapAddsPoints'
    | 'defaultActivity'
    | 'avoidTolls'
    | 'avoidMotorways'
    | 'country'
    | 'rerouteMode'
    | 'navDimMap'
    | 'navWarnings'
    | 'themeAuto'
    | 'navDashboard'
  >
>;

export interface GarageSnapshot {
  vehicles: Vehicle[];
  activeId: string | null;
}

export interface BackupData {
  routes: Route[];
  tracks: Track[];
  trips: Trip[];
  photos: Photo[];
  marks: Mark[];
  settings: SettingsSnapshot | null;
  garage: GarageSnapshot | null;
  calibration: Feedback[];
}

export interface BackupCounts {
  routes: number;
  tracks: number;
  trips: number;
  photos: number;
  marks: number;
  vehicles: number;
  feedback: number;
}

export const countsOf = (data: BackupData): BackupCounts => ({
  routes: data.routes.length,
  tracks: data.tracks.length,
  trips: data.trips.length,
  photos: data.photos.length,
  marks: data.marks.length,
  vehicles: data.garage?.vehicles.length ?? 0,
  feedback: data.calibration.length,
});

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function describeCounts(c: BackupCounts): string {
  const parts = [
    c.routes > 0 && plural(c.routes, 'parcours', 'parcours'),
    c.tracks > 0 && plural(c.tracks, 'trace', 'traces'),
    c.trips > 0 && plural(c.trips, 'voyage', 'voyages'),
    c.photos > 0 && plural(c.photos, 'photo', 'photos'),
    c.marks > 0 && plural(c.marks, 'repère', 'repères'),
    c.vehicles > 0 && plural(c.vehicles, 'véhicule', 'véhicules'),
    c.feedback > 0 && plural(c.feedback, 'retour de difficulté', 'retours de difficulté'),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'rien';
}

// ---------------------------------------------------------------------------------------------------------------------
// Encodage

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

const JPEG_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

function fromDataUrl(v: unknown): Blob {
  if (typeof v !== 'string' || v.length > MAX_PHOTO_BYTES * 1.4) throw new BackupError('Photo invalide.');
  const match = JPEG_URL.exec(v);
  if (!match) throw new BackupError('Photo invalide.');
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // Seules les images JPEG produites par l'application sont reprises.
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new BackupError('Photo invalide.');
  return new Blob([bytes], { type: 'image/jpeg' });
}

export const canCompress = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

async function gunzipText(blob: Blob): Promise<string> {
  const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BACKUP_TEXT_BYTES) {
      void reader.cancel().catch(() => {});
      throw new BackupError('Sauvegarde trop volumineuse.');
    }
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
  return new Blob(chunks).text();
}

export interface BackupFile {
  blob: Blob;
  name: string;
  mime: string;
}

export async function serializeBackup(data: BackupData, now = Date.now()): Promise<BackupFile> {
  const photos = [];
  for (const p of data.photos) {
    photos.push({
      id: p.id,
      ownerKind: p.ownerKind,
      ownerId: p.ownerId,
      lngLat: p.lngLat,
      caption: p.caption,
      takenAt: p.takenAt,
      blob: `data:image/jpeg;base64,${await toBase64(p.blob)}`,
      thumb: `data:image/jpeg;base64,${await toBase64(p.thumb)}`,
    });
  }
  const json = JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    routes: data.routes,
    tracks: data.tracks,
    trips: data.trips,
    photos,
    marks: data.marks,
    settings: data.settings,
    garage: data.garage,
    calibration: data.calibration,
  });
  const day = new Date(now).toISOString().slice(0, 10);
  const base = `groad-sauvegarde-${day}`;
  if (canCompress()) return { blob: await gzip(json), name: `${base}.json.gz`, mime: 'application/gzip' };
  return { blob: new Blob([json], { type: 'application/json' }), name: `${base}.json`, mime: 'application/json' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Lecture et contrôle

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []);
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);

function pick<T extends number>(v: unknown, choices: readonly T[]): T | undefined {
  return choices.find((c) => c === v);
}

export function sanitizeSettings(v: unknown): SettingsSnapshot | null {
  if (!isObject(v)) return null;
  const out: SettingsSnapshot = {};
  const theme = THEMES.find((t) => t === v.theme);
  if (theme) out.theme = theme;
  for (const key of ['gloveMode', 'systemTextSize', 'keepAwake', 'navVoice', 'navVibrate', 'nav3d', 'tapAddsPoints', 'navDimMap', 'navWarnings', 'themeAuto', 'navDashboard', 'avoidTolls', 'avoidMotorways'] as const) {
    const value = bool(v[key]);
    if (value !== undefined) out[key] = value;
  }
  if (typeof v.routerUrl === 'string' && isValidRouterUrl(v.routerUrl)) out.routerUrl = normalizeRouterUrl(v.routerUrl);
  const offRoute = pick(v.offRouteM, OFF_ROUTE_CHOICES);
  if (offRoute !== undefined) out.offRouteM = offRoute;
  const step = pick(v.recordStepM, RECORD_STEP_CHOICES);
  if (step !== undefined) out.recordStepM = step;
  if (v.defaultActivity !== undefined) out.defaultActivity = normalizeActivity(v.defaultActivity);
  if (typeof v.country === 'string' && countryOf(v.country)) out.country = v.country;
  const reroute = REROUTE_MODES.find((m) => m === v.rerouteMode);
  if (reroute) out.rerouteMode = reroute;
  return out;
}

const range = (v: unknown, min: number, max: number): number | undefined =>
  isNum(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : undefined;

export function sanitizeVehicle(v: unknown): Vehicle {
  if (!isObject(v) || !isSafeId(v.id)) throw new BackupError('Véhicule invalide.');
  const activity = normalizeActivity(v.activity);
  const icon = VEHICLE_ICONS.find((i) => i === v.icon) ?? DEFAULT_ICON[activity];
  const vehicle: Vehicle = {
    id: v.id,
    name: clipText(v.name, 60).trim() || 'Véhicule',
    activity,
    make: clipText(v.make, 60).trim(),
    model: clipText(v.model, 60).trim(),
    icon,
    color: typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : DEFAULT_VEHICLE_COLOR,
  };
  const tank = range(v.tankL, 0.1, 2000);
  const consumption = range(v.consumption, 0.1, 100);
  if (isNum(v.year) && Number.isInteger(v.year) && v.year >= MIN_YEAR && v.year <= MAX_YEAR) vehicle.year = v.year;
  if (tank !== undefined) vehicle.tankL = tank;
  if (consumption !== undefined) vehicle.consumption = consumption;
  const maintenance = sanitizeMaintenance(v.maintenance);
  if (maintenance.length > 0) vehicle.maintenance = maintenance;
  return vehicle;
}

function sanitizeGarage(v: unknown): GarageSnapshot | null {
  if (!isObject(v)) return null;
  const vehicles: Vehicle[] = [];
  for (const raw of list(v.vehicles).slice(0, 50)) {
    try {
      vehicles.push(sanitizeVehicle(raw));
    } catch {
      /* véhicule ignoré */
    }
  }
  return { vehicles, activeId: typeof v.activeId === 'string' && vehicles.some((x) => x.id === v.activeId) ? v.activeId : null };
}

function sanitizeTrip(v: unknown): Trip {
  const trip = parseTrip(v);
  if (!trip) throw new BackupError('Voyage invalide.');
  return trip;
}

function sanitizeFeedback(v: unknown): Feedback {
  if (!isObject(v) || !isSafeId(v.id) || !isNum(v.at) || (v.delta !== -1 && v.delta !== 0 && v.delta !== 1)) throw new BackupError('Retour invalide.');
  const shift = isNum(v.shift) ? Math.max(-2, Math.min(2, Math.round(v.shift))) : 0;
  return { id: v.id, activity: normalizeActivity(v.activity), at: v.at, delta: v.delta, shift };
}

function sanitizePhoto(v: unknown): Photo {
  if (!isObject(v) || !isSafeId(v.id) || !isSafeId(v.ownerId) || (v.ownerKind !== 'route' && v.ownerKind !== 'track' && v.ownerKind !== 'mark')) {
    throw new BackupError('Photo invalide.');
  }
  return {
    id: v.id,
    ownerKind: v.ownerKind,
    ownerId: v.ownerId,
    blob: fromDataUrl(v.blob),
    thumb: fromDataUrl(v.thumb),
    lngLat: parseLngLat(v.lngLat),
    caption: clipText(v.caption, 200).trim() || undefined,
    takenAt: isNum(v.takenAt) ? v.takenAt : 0,
  };
}

function each<T>(items: unknown[], clean: (v: unknown) => T): { ok: T[]; skipped: number } {
  const ok: T[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of items) {
    try {
      const item = clean(raw);
      const id = (item as { id: string }).id;
      if (seen.has(id)) {
        skipped++;
        continue;
      }
      seen.add(id);
      ok.push(item);
    } catch {
      skipped++;
    }
  }
  return { ok, skipped };
}

export interface ParsedBackup {
  data: BackupData;
  exportedAt: number | null;
  // Éléments du fichier qui n'étaient pas valides et ont été ignorés.
  skipped: number;
}

// Lit une sauvegarde (gzip ou JSON brut) : tout est contrôlé, rien n'est exécuté ni repris tel quel.
export async function parseBackup(file: Blob): Promise<ParsedBackup> {
  if (file.size > MAX_BACKUP_FILE_BYTES) throw new BackupError('Fichier trop volumineux.');
  let json: unknown;
  try {
    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const gz = head[0] === 0x1f && head[1] === 0x8b;
    if (gz && !canCompress()) throw new BackupError('Ce navigateur ne sait pas ouvrir une sauvegarde compressée : utilisez-en un plus récent.');
    json = JSON.parse(gz ? await gunzipText(file) : await file.text());
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('Sauvegarde illisible ou endommagée.');
  }
  if (!isObject(json) || !isBackupFormat(json.format)) throw new BackupError("Ce fichier n'est pas une sauvegarde Groad.");
  if (json.version !== BACKUP_VERSION) throw new BackupError('Version de sauvegarde non prise en charge : mettez l’application à jour.');

  const routes = each(list(json.routes), restoreRoute);
  const tracks = each(list(json.tracks), restoreTrack);
  const trips = each(list(json.trips), sanitizeTrip);
  const photos = each(list(json.photos), sanitizePhoto);
  const marks = each(list(json.marks), sanitizeMark);
  const calibration = each(list(json.calibration), sanitizeFeedback);
  return {
    data: {
      routes: routes.ok,
      tracks: tracks.ok,
      trips: trips.ok,
      photos: photos.ok,
      marks: marks.ok,
      settings: sanitizeSettings(json.settings),
      garage: sanitizeGarage(json.garage),
      calibration: calibration.ok,
    },
    exportedAt: isNum(json.exportedAt) ? json.exportedAt : null,
    skipped: routes.skipped + tracks.skipped + trips.skipped + photos.skipped + marks.skipped + calibration.skipped,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Base de données et réglages de l'appareil

const loadDb = () => import('@/db/db');

export function snapshotSettings(): SettingsSnapshot {
  const s = useSettingsStore.getState();
  return {
    theme: s.theme,
    themeAuto: s.themeAuto,
    gloveMode: s.gloveMode,
    systemTextSize: s.systemTextSize,
    keepAwake: s.keepAwake,
    routerUrl: s.routerUrl,
    offRouteM: s.offRouteM,
    recordStepM: s.recordStepM,
    navVoice: s.navVoice,
    navVibrate: s.navVibrate,
    nav3d: s.nav3d,
    tapAddsPoints: s.tapAddsPoints,
    defaultActivity: s.defaultActivity,
    avoidTolls: s.avoidTolls,
    avoidMotorways: s.avoidMotorways,
    country: s.country,
    rerouteMode: s.rerouteMode,
    navDimMap: s.navDimMap,
    navWarnings: s.navWarnings,
    navDashboard: s.navDashboard,
  };
}

export async function collectBackup(): Promise<BackupData> {
  const { db } = await loadDb();
  const [routes, tracks, trips, photos, marks] = await Promise.all([
    db.routes.toArray(),
    db.tracks.toArray(),
    db.trips.toArray(),
    db.photos.toArray(),
    db.marks.toArray(),
  ]);
  const garage = useGarageStore.getState();
  return {
    routes,
    tracks,
    trips,
    photos,
    marks,
    settings: snapshotSettings(),
    garage: { vehicles: garage.vehicles, activeId: garage.activeId },
    calibration: useCalibrationStore.getState().feedback,
  };
}

export { lastBackupAt, markBackup } from './lastBackup';

export interface RestoreResult {
  added: BackupCounts;
  // Éléments déjà présents sur l'appareil (même identifiant) : conservés tels quels.
  kept: BackupCounts;
  // Photos dont le parcours ou la trace n'existe pas sur l'appareil.
  orphanPhotos: number;
  // L'adresse du serveur d'itinéraire du fichier diffère de la vôtre : elle n'est jamais reprise (elle recevrait vos points de parcours).
  routerSkipped: boolean;
}

// Fusion : rien n'est supprimé ni écrasé. Les réglages ne s'appliquent que sur demande, sans jamais toucher aux autorisations.
export async function applyBackup(parsed: ParsedBackup, options: { settings: boolean }): Promise<RestoreResult> {
  const { db } = await loadDb();
  const { data } = parsed;
  const keys = async (table: { toCollection: () => { primaryKeys: () => PromiseLike<unknown[]> } }) =>
    new Set(((await table.toCollection().primaryKeys()) as string[]).map(String));

  const known = { routes: await keys(db.routes), tracks: await keys(db.tracks), trips: await keys(db.trips), photos: await keys(db.photos), marks: await keys(db.marks) };
  const routes = data.routes.filter((r) => !known.routes.has(r.id));
  const tracks = data.tracks.filter((t) => !known.tracks.has(t.id));
  const trips = data.trips.filter((t) => !known.trips.has(t.id));
  const marks = data.marks.filter((m) => !known.marks.has(m.id));
  await db.routes.bulkAdd(routes);
  await db.tracks.bulkAdd(tracks);
  await db.trips.bulkAdd(trips);
  await db.marks.bulkAdd(marks);

  const owners = new Set([...known.routes, ...known.tracks, ...known.marks, ...routes.map((r) => r.id), ...tracks.map((t) => t.id), ...marks.map((m) => m.id)]);
  const freshPhotos = data.photos.filter((p) => !known.photos.has(p.id));
  const photos = freshPhotos.filter((p) => owners.has(p.ownerId));
  await db.photos.bulkAdd(photos);

  let vehicles = 0;
  let routerSkipped = false;
  const feedback = useCalibrationStore.getState().merge(data.calibration);
  if (options.settings) {
    if (data.settings) {
      const { routerUrl, ...safe } = data.settings;
      routerSkipped = routerUrl !== undefined && routerUrl !== useSettingsStore.getState().routerUrl;
      useSettingsStore.setState(safe);
    }
    if (data.garage) {
      const garage = useGarageStore.getState();
      const have = new Set(garage.vehicles.map((v) => v.id));
      const extra = data.garage.vehicles.filter((v) => !have.has(v.id));
      vehicles = extra.length;
      const merged = [...garage.vehicles, ...extra];
      const activeId = garage.activeId ?? (data.garage.activeId && merged.some((v) => v.id === data.garage?.activeId) ? data.garage.activeId : null);
      useGarageStore.setState({ vehicles: merged, activeId });
    }
  }

  const [{ useTripsStore }, { usePhotosStore }, { useMarksStore }] = await Promise.all([
    import('@/features/trips/tripsStore'),
    import('@/features/photos/photosStore'),
    import('@/features/marks/marksStore'),
  ]);
  usePhotosStore.setState({ byOwner: {} });
  useMarksStore.setState({ marks: [] });
  await Promise.all([useRoutesStore.getState().load(), useTracksStore.getState().load(), useTripsStore.getState().load(), useMarksStore.getState().load()]);

  return {
    added: { routes: routes.length, tracks: tracks.length, trips: trips.length, photos: photos.length, marks: marks.length, vehicles, feedback },
    kept: {
      routes: data.routes.length - routes.length,
      tracks: data.tracks.length - tracks.length,
      trips: data.trips.length - trips.length,
      photos: data.photos.length - freshPhotos.length,
      marks: data.marks.length - marks.length,
      vehicles: options.settings ? (data.garage?.vehicles.length ?? 0) - vehicles : 0,
      feedback: data.calibration.length - feedback,
    },
    orphanPhotos: freshPhotos.length - photos.length,
    routerSkipped,
  };
}
