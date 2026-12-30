import { describe, expect, it } from 'vitest';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import { crc16, routeToFit, toFitTime, toSemicircles, trackToFit } from './fit';

interface Message {
  global: number;
  values: Record<number, number | string>;
}

// Relit un fichier FIT : en-tête, CRC, définitions et messages de données (petit-boutiste, sans champs de développeur).
function decode(bytes: Uint8Array): { messages: Message[]; dataSize: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(bytes[0]).toBe(14);
  expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('.FIT');
  expect(view.getUint16(12, true)).toBe(crc16(bytes, 0, 12));
  const dataSize = view.getUint32(4, true);
  expect(bytes.length).toBe(14 + dataSize + 2);
  expect(view.getUint16(14 + dataSize, true)).toBe(crc16(bytes, 0, 14 + dataSize));

  const defs = new Map<number, { global: number; fields: { num: number; size: number; base: number }[] }>();
  const messages: Message[] = [];
  let at = 14;
  while (at < 14 + dataSize) {
    const header = bytes[at++]!;
    if (header & 0x40) {
      const local = header & 0x0f;
      at += 2;
      const global = view.getUint16(at, true);
      at += 2;
      const count = bytes[at++]!;
      const fields = [];
      for (let i = 0; i < count; i++) {
        fields.push({ num: bytes[at]!, size: bytes[at + 1]!, base: bytes[at + 2]! });
        at += 3;
      }
      defs.set(local, { global, fields });
    } else {
      const def = defs.get(header & 0x0f);
      expect(def).toBeDefined();
      const values: Record<number, number | string> = {};
      for (const f of def!.fields) {
        if (f.base === 0x07) {
          const raw = bytes.slice(at, at + f.size);
          values[f.num] = new TextDecoder().decode(raw.slice(0, raw.indexOf(0)));
        } else if (f.size === 1) values[f.num] = bytes[at]!;
        else if (f.size === 2) values[f.num] = view.getUint16(at, true);
        else values[f.num] = f.base === 0x85 ? view.getInt32(at, true) : view.getUint32(at, true);
        at += f.size;
      }
      messages.push({ global: def!.global, values });
    }
  }
  expect(at).toBe(14 + dataSize);
  return { messages, dataSize };
}

const of = (messages: Message[], global: number) => messages.filter((m) => m.global === global);

const route = {
  id: 'r',
  name: 'Tour du Chasseral',
  activity: 'moto',
  points: [[7.0, 47.0], [7.01, 47.01], [7.02, 47.0]],
  closed: false,
  pois: [{ id: 'p', kind: 'fuel', name: 'Station é', lngLat: [7.01, 47.01] }],
  stats: { distanceM: 3000, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 600 },
  profile: null,
  createdAt: 0,
  updatedAt: Date.UTC(2026, 5, 1, 8, 0, 0),
} as unknown as Route;

const track = {
  id: 't',
  name: 'Sortie',
  activity: 'vtt',
  points: [[7.0, 47.0, 500, Date.UTC(2026, 5, 1, 8, 0, 0)], [7.001, 47.001, 510.5, Date.UTC(2026, 5, 1, 8, 0, 10)], [7.002, 47.002, null, Date.UTC(2026, 5, 1, 8, 0, 20)]],
  breaks: [],
  stats: { distanceM: 300, durationS: 20, movingS: 20, avgSpeedMs: 7, maxSpeedMs: 9, ascentM: 10, descentM: 0 },
  startedAt: Date.UTC(2026, 5, 1, 8, 0, 0),
  createdAt: 0,
  updatedAt: 0,
} as unknown as Track;

describe('crc16', () => {
  it('suit l\'algorithme du SDK FIT', () => {
    expect(crc16([])).toBe(0);
    // Valeur de référence calculée avec l'algorithme à tables de 4 bits du SDK Garmin.
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0xbb3d);
  });
});

describe('conversions', () => {
  it('convertit les degrés en semi-cercles et les dates en secondes FIT', () => {
    expect(toSemicircles(180)).toBe(2 ** 31);
    expect(toSemicircles(-90)).toBe(-(2 ** 30));
    expect(toFitTime(Date.UTC(1989, 11, 31))).toBe(0);
    expect(toFitTime(Date.UTC(1989, 11, 31, 0, 0, 10))).toBe(10);
  });
});

describe('routeToFit', () => {
  const { messages } = decode(routeToFit(route));

  it('écrit un fichier de type course avec son nom et son sport', () => {
    expect(of(messages, 0)[0]?.values[0]).toBe(6);
    expect(of(messages, 31)[0]?.values).toMatchObject({ 5: 'Tour du Chasseral', 4: 22 });
  });

  it('écrit un enregistrement par point, croissant en distance et en temps', () => {
    const records = of(messages, 20);
    expect(records).toHaveLength(3);
    const distances = records.map((r) => r.values[5] as number);
    expect(distances[0]).toBe(0);
    expect(distances[1]!).toBeGreaterThan(distances[0]!);
    expect(distances[2]!).toBeGreaterThan(distances[1]!);
    expect(records[0]!.values[253]).toBe(toFitTime(route.updatedAt));
    expect(records[2]!.values[253]!).toBeGreaterThan(records[0]!.values[253] as number);
    expect(records[0]!.values[0]).toBe(toSemicircles(47.0));
    expect(records[0]!.values[1]).toBe(toSemicircles(7.0));
    expect(records[0]!.values[2]).toBe(0xffff);
  });

  it('écrit le tour (lap), les points de parcours et l\'arrêt', () => {
    const lap = of(messages, 19)[0]!;
    expect(lap.values[9]).toBe(of(messages, 20)[2]!.values[5]);
    const point = of(messages, 32)[0]!;
    expect(point.values[6]).toBe('Station é');
    expect(point.values[4]).toBe(of(messages, 20)[1]!.values[5]);
    expect(of(messages, 21).map((e) => e.values[1])).toEqual([0, 9]);
  });
});

describe('trackToFit', () => {
  const { messages } = decode(trackToFit(track));

  it('écrit une activité avec un enregistrement par point et l\'altitude codée', () => {
    expect(of(messages, 0)[0]?.values[0]).toBe(4);
    const records = of(messages, 20);
    expect(records).toHaveLength(3);
    expect(records[0]!.values[2]).toBe((500 + 500) * 5);
    expect(records[1]!.values[2]).toBe(Math.round((510.5 + 500) * 5));
    expect(records[2]!.values[2]).toBe(0xffff);
  });

  it('écrit tour, session (VTT) et activité cohérents', () => {
    const session = of(messages, 18)[0]!;
    expect(session.values[5]).toBe(2);
    expect(session.values[6]).toBe(8);
    expect(session.values[7]).toBe(20_000);
    expect(session.values[8]).toBe(20_000);
    expect(session.values[9]).toBe(of(messages, 19)[0]!.values[9]);
    expect(of(messages, 34)).toHaveLength(1);
  });

  it('refuse une trace vide', () => {
    expect(() => trackToFit({ ...track, points: [] } as Track)).toThrow();
  });
});
