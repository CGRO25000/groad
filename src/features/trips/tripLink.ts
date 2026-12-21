import { simplifyIndexes } from '@/features/navigation/path';
import { ACTIVITIES, type Activity } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { base64url, clipName, fromBase64url, MAX_NAME_BYTES, SCALE, ShareError, unzigzag, writeVarint, zigzag } from '@/features/share/shareLink';
import type { LngLat } from '@/lib/geo';
import type { TripPlan } from './plan';
import { validDay } from './sanitize';
import { MAX_HOURS_RANGE, MAX_REST_DAYS, type Trip } from './types';

// Lien de partage d'un voyage : tous les tracés simplifiés sont dans le fragment (#t1=…), jamais envoyé au serveur d'hébergement.
export const TRIP_PARAM = 't1';
const VERSION = 1;
// Un voyage est plus long qu'un parcours : le lien reste collable dans une messagerie, mais pas toujours dans un SMS.
export const TRIP_LINK_MAX_CHARS = 6000;
const MAX_DECODE_CHARS = 40_000;
const MAX_STAGES = 40;
const MAX_STAGE_POINTS = 4000;
const MAX_TOTAL_POINTS = 20_000;
const DAY_MS = 86_400_000;

export interface SharedStage {
  name: string;
  activity: Activity;
  coords: LngLat[];
  restAfter: number;
}

export interface SharedTrip {
  name: string;
  startDate?: string;
  maxHoursPerDay: number;
  stages: SharedStage[];
}

const toDayNumber = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};
const fromDayNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

export function sharedTripOf(trip: Trip, plan: TripPlan): SharedTrip {
  return {
    name: trip.name,
    startDate: trip.startDate,
    maxHoursPerDay: trip.maxHoursPerDay,
    stages: plan.stages.flatMap((s): SharedStage[] => {
      const coords = s.route ? routePath(s.route) : [];
      return s.route && coords.length >= 2 ? [{ name: s.route.name, activity: s.route.activity, coords, restAfter: s.info.restAfter ?? 0 }] : [];
    }),
  };
}

export function encodeTrip(trip: SharedTrip): string {
  const hasDate = trip.startDate !== undefined && validDay(trip.startDate);
  const out: number[] = [VERSION, hasDate ? 1 : 0];
  const name = clipName(trip.name);
  writeVarint(out, name.length);
  out.push(...name);
  if (hasDate) writeVarint(out, toDayNumber(trip.startDate!));
  out.push(Math.min(MAX_HOURS_RANGE.max, Math.max(MAX_HOURS_RANGE.min, Math.round(trip.maxHoursPerDay))));
  writeVarint(out, trip.stages.length);
  for (const stage of trip.stages) {
    out.push(Math.max(0, ACTIVITIES.indexOf(stage.activity)), Math.min(MAX_REST_DAYS, Math.max(0, stage.restAfter)));
    const label = clipName(stage.name);
    writeVarint(out, label.length);
    out.push(...label);
    writeVarint(out, stage.coords.length);
    let prevX = 0;
    let prevY = 0;
    for (const [lng, lat] of stage.coords) {
      const x = Math.round(lng * SCALE);
      const y = Math.round(lat * SCALE);
      writeVarint(out, zigzag(x - prevX));
      writeVarint(out, zigzag(y - prevY));
      prevX = x;
      prevY = y;
    }
  }
  return base64url(out);
}

export function decodeTrip(payload: string): SharedTrip {
  if (payload.length > MAX_DECODE_CHARS || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new ShareError('Lien invalide.');
  let bytes: Uint8Array;
  try {
    bytes = fromBase64url(payload);
  } catch {
    throw new ShareError('Lien invalide.');
  }
  let pos = 0;
  const byte = () => {
    if (pos >= bytes.length) throw new ShareError('Lien tronqué : il a peut-être été coupé par la messagerie.');
    return bytes[pos++];
  };
  const varint = () => {
    let value = 0;
    let factor = 1;
    for (let i = 0; i < 6; i++) {
      const b = byte();
      value += (b & 0x7f) * factor;
      if (b < 0x80) return value;
      factor *= 128;
    }
    throw new ShareError('Lien invalide.');
  };
  const label = (fallback: string): string => {
    const length = varint();
    if (length > MAX_NAME_BYTES) throw new ShareError('Lien invalide.');
    const raw = bytes.slice(pos, pos + length);
    if (raw.length !== length) throw new ShareError('Lien tronqué : il a peut-être été coupé par la messagerie.');
    pos += length;
    return new TextDecoder().decode(raw).replace(/[\u0000-\u001f\u007f]/g, '').trim() || fallback;
  };

  if (byte() !== VERSION) throw new ShareError('Lien créé par une version plus récente de l’application.');
  const flags = byte();
  const name = label('Voyage reçu');
  let startDate: string | undefined;
  if (flags & 1) {
    const day = fromDayNumber(varint());
    if (!validDay(day)) throw new ShareError('Lien invalide.');
    startDate = day;
  }
  const maxHoursPerDay = byte();
  if (maxHoursPerDay < MAX_HOURS_RANGE.min || maxHoursPerDay > MAX_HOURS_RANGE.max) throw new ShareError('Lien invalide.');

  const count = varint();
  if (count < 1 || count > MAX_STAGES) throw new ShareError('Lien invalide.');
  const stages: SharedStage[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const activity = ACTIVITIES[byte()];
    const restAfter = byte();
    if (!activity || restAfter > MAX_REST_DAYS) throw new ShareError('Lien invalide.');
    const stageName = label(`Étape ${i + 1}`);
    const points = varint();
    total += points;
    if (points < 2 || points > MAX_STAGE_POINTS || total > MAX_TOTAL_POINTS) throw new ShareError('Lien invalide.');
    const coords: LngLat[] = [];
    let x = 0;
    let y = 0;
    for (let k = 0; k < points; k++) {
      x += unzigzag(varint());
      y += unzigzag(varint());
      const lng = x / SCALE;
      const lat = y / SCALE;
      if (!(lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90)) throw new ShareError('Lien invalide.');
      coords.push([lng, lat]);
    }
    stages.push({ name: stageName, activity, coords, restAfter });
  }
  if (pos !== bytes.length) throw new ShareError('Lien invalide.');
  return { name, startDate, maxHoursPerDay, stages };
}

export interface FittedTripLink {
  payload: string;
  points: number;
  // Écart maximal (m) toléré entre les tracés d'origine et leur version simplifiée.
  toleranceM: number;
  // Faux quand même des tracés réduits au minimum dépassent la taille demandée.
  fits: boolean;
}

// Simplifie tous les tracés (Douglas-Peucker) en augmentant la tolérance jusqu'à tenir dans la taille demandée.
export function fitTripLink(trip: SharedTrip, maxChars: number): FittedTripLink {
  let toleranceM = 5;
  for (;;) {
    const stages = trip.stages.map((stage) => ({ ...stage, coords: simplifyIndexes(stage.coords, toleranceM).map((i) => stage.coords[i]) }));
    const payload = encodeTrip({ ...trip, stages });
    const points = stages.reduce((sum, s) => sum + s.coords.length, 0);
    if (payload.length <= maxChars) return { payload, points, toleranceM, fits: true };
    if (stages.every((s) => s.coords.length <= 2)) return { payload, points, toleranceM, fits: false };
    toleranceM = Math.round(toleranceM * 1.5);
  }
}

export const tripLinkUrl = (base: string, payload: string): string => `${base}#${TRIP_PARAM}=${payload}`;

export function tripPayloadOfHash(hash: string): string | null {
  const match = new RegExp(`^#${TRIP_PARAM}=([A-Za-z0-9_-]+)$`).exec(hash);
  return match ? match[1] : null;
}
