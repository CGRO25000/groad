import { densify } from '@/features/routes/geometry';
import type { Activity, Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import type { Track } from '@/features/recording/types';
import { cumulativeM, type LngLat } from '@/lib/geo';

// Fichiers FIT (Garmin, Strava) : parcours en « course » à suivre sur un compteur, trace enregistrée en « activité ».
// Seuls les messages utiles sont écrits ; le format est vérifié par les tests (structure et CRC), pas sur un appareil.

const FIT_EPOCH_S = 631_065_600;
const SEMICIRCLE = 2 ** 31 / 180;
const PROFILE_VERSION = 2140;

const BASE = { enum: 0x00, uint8: 0x02, uint16: 0x84, sint32: 0x85, uint32: 0x86, uint32z: 0x8c, string: 0x07 } as const;
const SIZE: Record<Exclude<keyof typeof BASE, 'string'>, number> = { enum: 1, uint8: 1, uint16: 2, sint32: 4, uint32: 4, uint32z: 4 };
const INVALID = { enum: 0xff, uint8: 0xff, uint16: 0xffff, sint32: 0x7fffffff, uint32: 0xffffffff, uint32z: 0 } as const;

interface Field {
  num: number;
  type: keyof typeof BASE;
  // Longueur d'une chaîne (octets, zéro final compris).
  length?: number;
}

type Value = number | string | null;

const CRC_TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];

export function crc16(bytes: ArrayLike<number>, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i] ?? 0;
    let tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[byte & 0xf]!;
    tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0xf]!;
  }
  return crc;
}

export const toSemicircles = (degrees: number): number => Math.round(degrees * SEMICIRCLE);
export const toFitTime = (ms: number): number => Math.max(0, Math.round(ms / 1000) - FIT_EPOCH_S);
const altitude = (m: number | null | undefined): number | null => (typeof m === 'number' && Number.isFinite(m) ? Math.min(0xfffe, Math.max(0, Math.round((m + 500) * 5))) : null);
const cm = (m: number): number => Math.max(0, Math.round(m * 100));

class Writer {
  readonly bytes: number[] = [];
  private known = new Map<number, Field[]>();

  private put(value: number, size: number): void {
    // Petit-boutiste, valeurs signées comprises (complément à deux).
    let v = BigInt.asUintN(size * 8, BigInt(Math.trunc(value)));
    for (let i = 0; i < size; i++) {
      this.bytes.push(Number(v & 0xffn));
      v >>= 8n;
    }
  }

  define(local: number, global: number, fields: Field[]): void {
    this.known.set(local, fields);
    this.bytes.push(0x40 | local, 0, 0);
    this.put(global, 2);
    this.bytes.push(fields.length);
    for (const f of fields) this.bytes.push(f.num, f.type === 'string' ? (f.length ?? 16) : SIZE[f.type], BASE[f.type]);
  }

  data(local: number, values: Value[]): void {
    const fields = this.known.get(local);
    if (!fields) throw new Error(`Message local ${local} non défini`);
    this.bytes.push(local);
    fields.forEach((f, i) => {
      const value = values[i] ?? null;
      if (f.type === 'string') {
        const length = f.length ?? 16;
        const text = new TextEncoder().encode(typeof value === 'string' ? value : '');
        // Coupe sur un caractère entier : un octet de suite UTF-8 laissé en bout rendrait la chaîne invalide.
        let end = Math.min(text.length, length - 1);
        while (end > 0 && ((text[end] ?? 0) & 0xc0) === 0x80) end--;
        for (let k = 0; k < length; k++) this.bytes.push(k < end ? (text[k] ?? 0) : 0);
        return;
      }
      this.put(typeof value === 'number' ? value : INVALID[f.type], SIZE[f.type]);
    });
  }

  finish(): Uint8Array {
    const body = this.bytes;
    const out = new Uint8Array(14 + body.length + 2);
    const view = new DataView(out.buffer);
    out[0] = 14;
    out[1] = 0x20;
    view.setUint16(2, PROFILE_VERSION, true);
    view.setUint32(4, body.length, true);
    out.set([0x2e, 0x46, 0x49, 0x54], 8);
    view.setUint16(12, crc16(out, 0, 12), true);
    out.set(body, 14);
    view.setUint16(14 + body.length, crc16(out, 0, 14 + body.length), true);
    return out;
  }
}

// Sport FIT : conduite, moto, VTT, randonnée.
const SPORT: Record<Activity, { sport: number; sub: number }> = {
  '4x4': { sport: 24, sub: 0 },
  moto: { sport: 22, sub: 0 },
  quad: { sport: 22, sub: 0 },
  vtt: { sport: 2, sub: 8 },
  rando: { sport: 17, sub: 0 },
};

const FILE_ID = (type: number, time: number, w: Writer) => {
  w.define(0, 0, [{ num: 0, type: 'enum' }, { num: 1, type: 'uint16' }, { num: 2, type: 'uint16' }, { num: 3, type: 'uint32z' }, { num: 4, type: 'uint32' }]);
  // Fabricant 255 : « développement », réservé aux logiciels qui n'ont pas d'identifiant attribué.
  w.data(0, [type, 255, 0, 1, time]);
};

interface Sample {
  lngLat: LngLat;
  ele: number | null;
  distanceM: number;
  // Horodatage en ms.
  t: number;
}

function writeRecords(w: Writer, samples: Sample[], local: number): void {
  w.define(local, 20, [{ num: 253, type: 'uint32' }, { num: 0, type: 'sint32' }, { num: 1, type: 'sint32' }, { num: 2, type: 'uint16' }, { num: 5, type: 'uint32' }]);
  for (const s of samples) w.data(local, [toFitTime(s.t), toSemicircles(s.lngLat[1]), toSemicircles(s.lngLat[0]), altitude(s.ele), cm(s.distanceM)]);
}

// Parcours planifié : « course » à suivre. Les horaires sont fictifs (allure moyenne du parcours) : le compteur n'en a besoin que pour l'ordre.
export function routeToFit(route: Route): Uint8Array {
  const path = routePath(route);
  const profile = route.profile && route.profile.ele.length >= 2 ? route.profile : null;
  const dense = profile ? densify(path, profile.stepM) : null;
  const coords = dense && profile ? dense.coords.slice(0, Math.min(dense.coords.length, profile.ele.length)) : path;
  const cum = cumulativeM(coords);
  const total = cum.at(-1) ?? 0;
  const speed = route.stats.durationS > 0 && total > 0 ? total / route.stats.durationS : 5;
  const t0 = route.updatedAt;
  const samples: Sample[] = coords.map((lngLat, i) => ({ lngLat, ele: profile?.ele[i] ?? null, distanceM: cum[i] ?? 0, t: t0 + ((cum[i] ?? 0) / speed) * 1000 }));
  const first = samples[0];
  const last = samples.at(-1);
  if (!first || !last) throw new Error('Parcours vide');

  const w = new Writer();
  FILE_ID(6, toFitTime(t0), w);
  w.define(1, 31, [{ num: 5, type: 'string', length: 32 }, { num: 4, type: 'enum' }]);
  w.data(1, [route.name, SPORT[route.activity].sport]);
  w.define(2, 21, [{ num: 253, type: 'uint32' }, { num: 0, type: 'enum' }, { num: 1, type: 'enum' }]);
  w.data(2, [toFitTime(first.t), 0, 0]);
  writeRecords(w, samples, 3);
  w.define(4, 19, [{ num: 253, type: 'uint32' }, { num: 2, type: 'uint32' }, { num: 3, type: 'sint32' }, { num: 4, type: 'sint32' }, { num: 5, type: 'sint32' }, { num: 6, type: 'sint32' }, { num: 7, type: 'uint32' }, { num: 8, type: 'uint32' }, { num: 9, type: 'uint32' }]);
  const elapsed = Math.max(1, Math.round((last.t - first.t) / 1000)) * 1000;
  w.data(4, [toFitTime(last.t), toFitTime(first.t), toSemicircles(first.lngLat[1]), toSemicircles(first.lngLat[0]), toSemicircles(last.lngLat[1]), toSemicircles(last.lngLat[0]), elapsed, elapsed, cm(total)]);
  // Points d'intérêt : posés au plus près du tracé pour que le compteur les annonce à l'approche.
  const pois = (route.pois ?? []).slice(0, 100);
  if (pois.length > 0) {
    w.define(5, 32, [{ num: 1, type: 'uint32' }, { num: 2, type: 'sint32' }, { num: 3, type: 'sint32' }, { num: 4, type: 'uint32' }, { num: 5, type: 'enum' }, { num: 6, type: 'string', length: 16 }]);
    for (const poi of pois) {
      let best = 0;
      let bestGap = Infinity;
      samples.forEach((s, i) => {
        const gap = (s.lngLat[0] - poi.lngLat[0]) ** 2 + (s.lngLat[1] - poi.lngLat[1]) ** 2;
        if (gap < bestGap) {
          bestGap = gap;
          best = i;
        }
      });
      const at = samples[best]!;
      w.data(5, [toFitTime(at.t), toSemicircles(poi.lngLat[1]), toSemicircles(poi.lngLat[0]), cm(at.distanceM), 0, poi.name]);
    }
  }
  w.define(6, 21, [{ num: 253, type: 'uint32' }, { num: 0, type: 'enum' }, { num: 1, type: 'enum' }]);
  w.data(6, [toFitTime(last.t), 0, 9]);
  return w.finish();
}

// Trace enregistrée : « activité » avec un point par mesure, à envoyer sur Strava ou Garmin Connect.
export function trackToFit(track: Track): Uint8Array {
  const points = track.points;
  if (points.length === 0) throw new Error('Trace vide');
  const cum = cumulativeM(points.map((p): LngLat => [p[0], p[1]]));
  const samples: Sample[] = points.map((p, i) => ({ lngLat: [p[0], p[1]], ele: p[2], distanceM: cum[i] ?? 0, t: p[3] }));
  const first = samples[0]!;
  const last = samples.at(-1)!;
  const total = cum.at(-1) ?? 0;
  const elapsedMs = Math.max(1, last.t - first.t);
  const timerMs = track.stats.durationS > 0 ? Math.round(track.stats.durationS * 1000) : elapsedMs;
  const sport = SPORT[track.activity];

  const w = new Writer();
  FILE_ID(4, toFitTime(first.t), w);
  writeRecords(w, samples, 1);
  w.define(2, 19, [{ num: 253, type: 'uint32' }, { num: 2, type: 'uint32' }, { num: 7, type: 'uint32' }, { num: 8, type: 'uint32' }, { num: 9, type: 'uint32' }, { num: 254, type: 'uint16' }]);
  w.data(2, [toFitTime(last.t), toFitTime(first.t), elapsedMs, timerMs, cm(total), 0]);
  w.define(3, 18, [{ num: 253, type: 'uint32' }, { num: 2, type: 'uint32' }, { num: 5, type: 'enum' }, { num: 6, type: 'enum' }, { num: 7, type: 'uint32' }, { num: 8, type: 'uint32' }, { num: 9, type: 'uint32' }, { num: 25, type: 'uint16' }, { num: 26, type: 'uint16' }, { num: 254, type: 'uint16' }]);
  w.data(3, [toFitTime(last.t), toFitTime(first.t), sport.sport, sport.sub, elapsedMs, timerMs, cm(total), 0, 1, 0]);
  w.define(4, 34, [{ num: 253, type: 'uint32' }, { num: 0, type: 'uint32' }, { num: 1, type: 'uint16' }, { num: 2, type: 'enum' }, { num: 3, type: 'enum' }, { num: 4, type: 'enum' }]);
  w.data(4, [toFitTime(last.t), timerMs, 1, 0, 26, 1]);
  return w.finish();
}
