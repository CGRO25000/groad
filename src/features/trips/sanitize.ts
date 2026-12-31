import { clipText, isNum, isObject, isSafeId } from '@/features/exchange/groadFile';
import { POI_KINDS } from '@/features/poi/poi';
import { ACTIVITIES } from '@/features/routes/types';
import type { Avoid } from '@/features/routing/avoid';
import {
  CURRENCIES,
  DAY_PATTERN,
  LIMITS,
  MAX_HOURS_RANGE,
  MAX_REST_DAYS,
  TIME_PATTERN,
  TRIP_COLORS,
  TRIP_ICONS,
  type ChecklistItem,
  type Lodging,
  type StageInfo,
  type Trip,
  type TripWaypoint,
} from './types';

// Clés qui ne doivent jamais servir d'identifiant : elles modifieraient le prototype d'un objet.
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const safeId = (v: unknown): v is string => isSafeId(v) && !FORBIDDEN.has(v);

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const clean = (v: unknown, max: number): string | undefined => clipText(v, max).trim() || undefined;
const bounded = (v: unknown, min: number, max: number): number | undefined => (isNum(v) && v >= min && v <= max ? v : undefined);
const integer = (v: unknown, min: number, max: number): number | undefined => {
  const n = bounded(v, min, max);
  return n === undefined ? undefined : Math.round(n);
};
const money = (v: unknown): number | undefined => {
  const n = bounded(v, 0, 1_000_000);
  return n === undefined ? undefined : Math.round(n * 100) / 100;
};

export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function lodging(v: unknown): Lodging | undefined {
  if (!isObject(v)) return undefined;
  const fields = { name: clean(v.name, LIMITS.lodging), address: clean(v.address, 200), phone: clean(v.phone, 40), ref: clean(v.ref, 60) };
  if (!fields.name && !fields.address && !fields.phone && !fields.ref) return undefined;
  const out: Lodging = { name: fields.name ?? '' };
  if (fields.address) out.address = fields.address;
  if (fields.phone) out.phone = fields.phone;
  if (fields.ref) out.ref = fields.ref;
  if (v.auto === true && out.name) out.auto = true;
  return out;
}

function stageInfo(v: unknown): StageInfo | undefined {
  if (!isObject(v)) return undefined;
  const info: StageInfo = {};
  const note = clean(v.note, LIMITS.note);
  if (note) info.note = note;
  if (typeof v.startTime === 'string' && TIME_PATTERN.test(v.startTime)) info.startTime = v.startTime;
  if (info.startTime && v.autoStart === true) info.autoStart = true;
  const stay = lodging(v.lodging);
  if (stay) info.lodging = stay;
  const lodgingCost = money(v.lodgingCost);
  if (lodgingCost) info.lodgingCost = lodgingCost;
  const otherCost = money(v.otherCost);
  if (otherCost) info.otherCost = otherCost;
  const rest = integer(v.restAfter, 1, MAX_REST_DAYS);
  if (rest) info.restAfter = rest;
  if (v.done === true) {
    info.done = true;
    if (isNum(v.doneAt)) info.doneAt = v.doneAt;
  }
  const tracks = [...new Set(list(v.trackIds).filter(safeId))].slice(0, 20);
  if (tracks.length > 0) info.trackIds = tracks;
  return Object.keys(info).length > 0 ? info : undefined;
}

function checklist(v: unknown): ChecklistItem[] | undefined {
  const items: ChecklistItem[] = [];
  const seen = new Set<string>();
  for (const raw of list(v).slice(0, LIMITS.checklistItems)) {
    if (!isObject(raw)) continue;
    const text = clean(raw.text, LIMITS.checklistText);
    if (!text) continue;
    let id = safeId(raw.id) ? raw.id : `c${items.length}`;
    while (seen.has(id)) id = `${id}x`;
    seen.add(id);
    items.push({ id, text, done: raw.done === true });
  }
  return items.length > 0 ? items : undefined;
}

function waypoints(v: unknown): TripWaypoint[] | undefined {
  const out: TripWaypoint[] = [];
  const seen = new Set<string>();
  for (const raw of list(v).slice(0, LIMITS.waypoints)) {
    if (!isObject(raw) || !Array.isArray(raw.lngLat)) continue;
    const lng = bounded(raw.lngLat[0], -180, 180);
    const lat = bounded(raw.lngLat[1], -90, 90);
    if (lng === undefined || lat === undefined) continue;
    let id = safeId(raw.id) ? raw.id : `w${out.length}`;
    while (seen.has(id)) id = `${id}x`;
    seen.add(id);
    const point: TripWaypoint = { id, name: clean(raw.name, LIMITS.waypointName) ?? 'Lieu', lngLat: [lng, lat] };
    if (raw.overnight === true) point.overnight = true;
    const poi = POI_KINDS.find((k) => k === raw.poi);
    if (poi) point.poi = poi;
    const note = clean(raw.note, LIMITS.waypointNote);
    if (note) point.note = note;
    const pause = integer(raw.pauseMin, 1, LIMITS.pauseMin);
    if (pause) point.pauseMin = pause;
    const auto = (['stop', 'stay', 'cut'] as const).find((a) => a === raw.auto);
    if (auto) point.auto = auto;
    if (auto && raw.kept === true) point.kept = true;
    if (raw.endsDay === true) point.endsDay = true;
    out.push(point);
  }
  return out.length > 0 ? out : undefined;
}

// Voyage lu depuis une sauvegarde ou un fichier reçu : tout est contrôlé, les valeurs hors limites sont ignorées.
export function sanitizeTrip(v: unknown): Trip | null {
  if (!isObject(v) || !safeId(v.id)) return null;
  const stageIds = [...new Set(list(v.stageIds).filter(safeId))].slice(0, LIMITS.stages);
  const trip: Trip = {
    id: v.id,
    name: clipText(v.name, LIMITS.name).trim() || 'Voyage',
    stageIds,
    maxHoursPerDay: integer(v.maxHoursPerDay, MAX_HOURS_RANGE.min, MAX_HOURS_RANGE.max) ?? 6,
    createdAt: isNum(v.createdAt) ? v.createdAt : 0,
    updatedAt: isNum(v.updatedAt) ? v.updatedAt : 0,
  };
  if (validDay(v.startDate)) trip.startDate = v.startDate;
  const description = clean(v.description, LIMITS.description);
  if (description) trip.description = description;
  const color = TRIP_COLORS.find((c) => c.id === v.color);
  if (color) trip.color = color.id;
  const icon = TRIP_ICONS.find((i) => i === v.icon);
  if (icon) trip.icon = icon;
  if (safeId(v.vehicleId)) trip.vehicleId = v.vehicleId;
  const riders = integer(v.riders, 1, LIMITS.riders);
  if (riders) trip.riders = riders;
  if (typeof v.startTime === 'string' && TIME_PATTERN.test(v.startTime)) trip.startTime = v.startTime;
  const breakMin = integer(v.breakMin, 0, LIMITS.breakMin);
  if (breakMin !== undefined) trip.breakMin = breakMin;
  const fuelPrice = bounded(v.fuelPrice, 0, 100);
  if (fuelPrice) trip.fuelPrice = Math.round(fuelPrice * 1000) / 1000;
  const currency = CURRENCIES.find((c) => c === v.currency);
  if (currency) trip.currency = currency;
  const items = checklist(v.checklist);
  if (items) trip.checklist = items;
  const points = waypoints(v.waypoints);
  if (points) trip.waypoints = points;
  const activity = ACTIVITIES.find((a) => a === v.activity);
  if (activity) trip.activity = activity;
  const terrain = integer(v.terrain, 0, 100);
  if (terrain !== undefined) trip.terrain = terrain;
  if (isObject(v.avoid)) trip.avoid = { tolls: v.avoid.tolls === true, motorways: v.avoid.motorways === true, ...(v.avoid.curvy === true ? { curvy: true } : {}) } satisfies Avoid;
  if (v.noRepeat === false) trip.noRepeat = false;
  const auto = [...new Set(list(v.autoRouteIds).filter(safeId))].filter((id) => stageIds.includes(id));
  if (auto.length > 0) trip.autoRouteIds = auto;
  if (auto.length > 0 && typeof v.autoSig === 'string' && v.autoSig.length <= 6000) trip.autoSig = v.autoSig;
  if (auto.length > 0 && typeof v.routeSig === 'string' && v.routeSig.length <= 12_000) trip.routeSig = v.routeSig;
  if (isNum(v.startedAt)) trip.startedAt = v.startedAt;
  if (isNum(v.finishedAt) && trip.startedAt !== undefined) trip.finishedAt = v.finishedAt;

  if (isObject(v.stageInfo)) {
    const infos: Record<string, StageInfo> = {};
    for (const id of stageIds) {
      const info = stageInfo(v.stageInfo[id]);
      if (info) infos[id] = info;
    }
    if (Object.keys(infos).length > 0) trip.stageInfo = infos;
  }
  return trip;
}

// Ce qui reste d'un voyage une fois partagé : ni progression, ni traces, ni véhicule du garage, ni cases cochées.
export function shareableTrip(trip: Trip): Trip {
  const { vehicleId: _vehicle, startedAt: _started, finishedAt: _finished, autoRouteIds: _auto, autoSig: _sig, routeSig: _route, ...rest } = trip;
  const stageInfo: Record<string, StageInfo> = {};
  for (const [id, info] of Object.entries(trip.stageInfo ?? {})) {
    const { done: _done, doneAt: _doneAt, trackIds: _tracks, ...kept } = info;
    if (Object.keys(kept).length > 0) stageInfo[id] = kept;
  }
  const out: Trip = { ...rest, stageInfo: Object.keys(stageInfo).length > 0 ? stageInfo : undefined };
  if (!out.stageInfo) delete out.stageInfo;
  if (trip.checklist) out.checklist = trip.checklist.map((item) => ({ ...item, done: false }));
  return out;
}
