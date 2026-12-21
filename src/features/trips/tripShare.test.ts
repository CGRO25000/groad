import { describe, expect, it } from 'vitest';
import { ImportError } from '@/features/exchange/groadFile';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { ShareError } from '@/features/share/shareLink';
import { planTrip } from './plan';
import { parseTripFile, tripToFile } from './tripFile';
import { decodeTrip, encodeTrip, fitTripLink, sharedTripOf, tripLinkUrl, tripPayloadOfHash, type SharedTrip } from './tripLink';
import { tripIcs, tripSummaryText } from './tripShare';
import { summarizeTrip } from './tripStats';
import type { Trip } from './types';

const KM = 1 / 111.195;

function stage(id: string, from: LngLat, km: number, extra: Partial<Route> = {}): Route {
  const coords: LngLat[] = Array.from({ length: 40 }, (_, i) => [from[0] + Math.sin(i / 5) * 0.004, from[1] + (km * KM * i) / 39]);
  return {
    id,
    name: `Étape ${id} — col`,
    activity: '4x4',
    points: [coords[0], coords[39]],
    closed: false,
    legs: [{ coords, split: null }],
    stats: { distanceM: km * 1000, ascentM: 300, descentM: 200, minEleM: 400, maxEleM: 1500, durationS: km * 90 },
    profile: null,
    pois: [{ id: 'p', kind: 'lodging', name: 'Gîte', lngLat: coords[39] }],
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Route;
}

const a = stage('a', [7, 47], 60);
const b = stage('b', [7, 47 + 60 * KM], 80);
const trip: Trip = {
  id: 'trip1',
  name: 'Tour d’été, Jura & Alpes',
  stageIds: ['a', 'b'],
  startDate: '2026-07-10',
  maxHoursPerDay: 5,
  createdAt: 1,
  updatedAt: 2,
  description: 'Deux jours sur les pistes.',
  riders: 2,
  fuelPrice: 1.9,
  currency: 'CHF',
  vehicleId: 'garage-1',
  startedAt: 50,
  checklist: [{ id: 'c1', text: 'Gants', done: true }],
  stageInfo: {
    a: { note: 'Faire le plein à Delémont', lodging: { name: 'Hôtel Bellevue', address: '1 rue du Col, Delémont', phone: '+41 32 000 00 00', ref: 'AB12' }, lodgingCost: 140, restAfter: 1, done: true, trackIds: ['tr'] },
  },
};

describe('lien de partage d’un voyage', () => {
  const shared = sharedTripOf(trip, planTrip(trip, [a, b]));

  it('conserve nom, date, durée visée, étapes et repos', () => {
    const decoded = decodeTrip(encodeTrip(shared));
    expect(decoded.name).toBe(trip.name);
    expect(decoded.startDate).toBe('2026-07-10');
    expect(decoded.maxHoursPerDay).toBe(5);
    expect(decoded.stages.map((s) => [s.name, s.activity, s.restAfter])).toEqual([
      ['Étape a — col', '4x4', 1],
      ['Étape b — col', '4x4', 0],
    ]);
    expect(decoded.stages[0].coords).toHaveLength(40);
    expect(decoded.stages[0].coords[10][0]).toBeCloseTo(shared.stages[0].coords[10][0], 4);
    expect(decoded.stages[1].coords[39][1]).toBeCloseTo(shared.stages[1].coords[39][1], 4);
  });

  it('se passe de date de départ', () => {
    expect(decodeTrip(encodeTrip({ ...shared, startDate: undefined })).startDate).toBeUndefined();
  });

  it('se simplifie pour tenir dans la taille demandée', () => {
    const full = encodeTrip(shared);
    const fitted = fitTripLink(shared, Math.floor(full.length / 2));
    expect(fitted.fits).toBe(true);
    expect(fitted.payload.length).toBeLessThanOrEqual(Math.floor(full.length / 2));
    expect(fitted.points).toBeLessThan(80);
    expect(fitted.toleranceM).toBeGreaterThan(5);
    expect(decodeTrip(fitted.payload).stages).toHaveLength(2);
    expect(fitTripLink(shared, 10).fits).toBe(false);
  });

  it('reconnaît le fragment et compose l’adresse', () => {
    const payload = encodeTrip(shared);
    expect(tripPayloadOfHash(`#t1=${payload}`)).toBe(payload);
    expect(tripPayloadOfHash(`#r1=${payload}`)).toBeNull();
    expect(tripPayloadOfHash('#t1=a b')).toBeNull();
    expect(tripLinkUrl('https://exemple.ch/', payload)).toBe(`https://exemple.ch/#t1=${payload}`);
  });

  it('refuse les liens abîmés', () => {
    const payload = encodeTrip(shared);
    expect(() => decodeTrip('')).toThrow(ShareError);
    expect(() => decodeTrip('%%%')).toThrow(ShareError);
    expect(() => decodeTrip(payload.slice(0, payload.length - 8))).toThrow(ShareError);
    expect(() => decodeTrip(`${payload}AAAA`)).toThrow(ShareError);
    const bad: SharedTrip = { ...shared, stages: [] };
    expect(() => decodeTrip(encodeTrip(bad))).toThrow(ShareError);
  });
});

describe('fichier de voyage', () => {
  let counter = 0;
  const newId = () => `n${++counter}`;
  const file = tripToFile(trip, [a, b], 123);

  it('emporte les réglages et les parcours, pas la progression', () => {
    const json = JSON.parse(file) as { kind: string; trip: Trip; routes: { id: string }[] };
    expect(json.kind).toBe('trip');
    expect(json.routes.map((r) => r.id)).toEqual(['a', 'b']);
    expect(json.trip.vehicleId).toBeUndefined();
    expect(json.trip.startedAt).toBeUndefined();
    expect(json.trip.stageInfo?.a.done).toBeUndefined();
    expect(json.trip.stageInfo?.a.trackIds).toBeUndefined();
  });

  it('se relit avec de nouveaux identifiants', () => {
    const { trip: imported, routes } = parseTripFile(file, newId, 500);
    expect(imported.id).not.toBe('trip1');
    expect(imported).toMatchObject({ name: trip.name, startDate: '2026-07-10', maxHoursPerDay: 5, riders: 2, fuelPrice: 1.9, createdAt: 500 });
    expect(routes).toHaveLength(2);
    expect(imported.stageIds).toEqual(routes.map((r) => r.id));
    expect(routes.some((r) => r.id === 'a')).toBe(false);
    const first = imported.stageInfo?.[routes[0].id];
    expect(first).toMatchObject({ note: 'Faire le plein à Delémont', lodgingCost: 140, restAfter: 1, lodging: { name: 'Hôtel Bellevue', ref: 'AB12' } });
    expect(first?.done).toBeUndefined();
    expect(imported.checklist?.[0]).toMatchObject({ text: 'Gants', done: false });
    expect(routes[0].stats.distanceM).toBeGreaterThan(50_000);
  });

  it('peut être importé deux fois sans collision', () => {
    const one = parseTripFile(file, newId, 1);
    const two = parseTripFile(file, newId, 1);
    expect(new Set([one.trip.id, two.trip.id, ...one.routes.map((r) => r.id), ...two.routes.map((r) => r.id)]).size).toBe(6);
  });

  it('refuse les fichiers invalides', () => {
    expect(() => parseTripFile('pas du json', newId)).toThrow(ImportError);
    expect(() => parseTripFile(JSON.stringify({ format: 'groad', version: 1, kind: 'route' }), newId)).toThrow(/voyage Groad/);
    expect(() => parseTripFile(JSON.stringify({ format: 'groad', version: 2, kind: 'trip' }), newId)).toThrow(/Version/);
    expect(() => parseTripFile(JSON.stringify({ format: 'groad', version: 1, kind: 'trip', trip: { id: 'x' }, routes: [] }), newId)).toThrow(/aucune étape/);
    const orphan = JSON.parse(file) as { trip: Trip };
    orphan.trip.stageIds = ['zzz'];
    expect(() => parseTripFile(JSON.stringify(orphan), newId)).toThrow(/aucune étape/);
  });

  it('ignore les parcours qui ne sont pas des étapes', () => {
    const extra = JSON.parse(file) as { routes: unknown[] };
    extra.routes.push(JSON.parse(tripToFile({ ...trip, stageIds: ['c'] }, [stage('c', [8, 47], 20)])).routes[0]);
    expect(parseTripFile(JSON.stringify(extra), newId).routes).toHaveLength(2);
  });
});

describe('résumé et agenda', () => {
  const plan = planTrip(trip, [a, b]);
  const summary = summarizeTrip(trip, plan);

  it('le résumé texte donne dates, étapes, horaires, hébergement et notes', () => {
    const text = tripSummaryText(trip, plan, summary);
    expect(text.split('\n')[0]).toBe(trip.name);
    expect(text).toContain('Deux jours sur les pistes.');
    expect(text).toContain('Jour 1 (vendredi 10 juillet) : Étape a — col');
    expect(text).toContain('Nuit : Hôtel Bellevue · 1 rue du Col, Delémont · +41 32 000 00 00 · réf. AB12');
    expect(text).toContain('Note : Faire le plein à Delémont');
    expect(text).toContain('Puis 1 jour de repos');
    expect(text).toContain('Jour 2 (dimanche 12 juillet)');
    expect(text).toMatch(/départ 08:30/);
    expect(text).toContain('Budget estimé : 140');
  });

  it('l’agenda crée un événement par étape et par jour de repos', () => {
    const ics = tripIcs(trip, plan, Date.UTC(2026, 0, 1))!;
    expect(ics.name).toBe('tour-d-ete-jura-alpes.ics');
    expect(ics.mime).toBe('text/calendar');
    const lines = ics.content.split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
    expect(lines).toContain('DTSTART;VALUE=DATE:20260710');
    expect(lines).toContain('DTSTART;VALUE=DATE:20260711');
    expect(lines).toContain('DTSTART;VALUE=DATE:20260712');
    expect(lines).toContain('DTEND;VALUE=DATE:20260713');
    expect(lines).toContain('DTSTAMP:20260101T000000Z');
    expect(ics.content).toContain('jour de repos');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.content.endsWith('\r\n')).toBe(true);
  });

  it('échappe les caractères spéciaux de l’agenda', () => {
    const odd = { ...trip, name: 'A,B;C\\D' };
    const ics = tripIcs(odd, planTrip(odd, [a, b]))!;
    expect(ics.content.replace(/\r\n /g, '')).toContain('SUMMARY:A\\,B\\;C\\\\D · jour 1');
  });

  it('sans date de départ, pas d’agenda', () => {
    expect(tripIcs({ ...trip, startDate: undefined }, planTrip({ ...trip, startDate: undefined }, [a, b]))).toBeNull();
  });
});
