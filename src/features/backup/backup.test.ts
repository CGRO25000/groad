import { describe, expect, it } from 'vitest';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import { cumulativeM } from '@/lib/geo';
import { BackupError, parseBackup, sanitizeSettings, sanitizeVehicle, serializeBackup, type BackupData } from './backup';

const route: Route = {
  id: 'r1',
  name: 'Col du test',
  activity: '4x4',
  points: [
    [7.18, 47.19],
    [7.2, 47.22],
  ],
  closed: false,
  terrain: 70,
  difficulty: 'hard',
  legs: [
    {
      coords: [
        [7.18, 47.19],
        [7.19, 47.205],
        [7.2, 47.22],
      ],
      split: { road: 1000, track: 500, path: 0 },
      surface: [
        [0, 'road'],
        [1000, 'track'],
      ],
    },
  ],
  events: [],
  rating: 'hard',
  identity: { color: '#ef4444', symbol: 'star', glyph: '🚙' },
  pois: [],
  stats: { distanceM: 3600, ascentM: 100, descentM: 20, minEleM: 600, maxEleM: 700, durationS: 700 },
  profile: { stepM: 1000, ele: [600, 650, 700, 690] },
  createdAt: 111,
  updatedAt: 222,
};

const track: Track = {
  id: 't1',
  name: 'Balade',
  activity: 'moto',
  points: [
    [7.1, 47.1, 500, 1_700_000_000_000],
    [7.101, 47.101, 505, 1_700_000_005_000],
  ],
  breaks: [],
  stats: { distanceM: 0, durationS: 0, movingS: 0, avgSpeedMs: null, maxSpeedMs: 0, ascentM: null, descentM: null },
  analysis: {
    at: 5,
    split: { road: 10, track: 20, path: 30 },
    unknownM: 4,
    events: [],
    rating: 'medium',
    slopes: true,
  },
  startedAt: 1_700_000_000_000,
  createdAt: 333,
  updatedAt: 444,
};

const jpeg = (n: number) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n, 2, 3, 4])], { type: 'image/jpeg' });

const data: BackupData = {
  routes: [route],
  tracks: [track],
  trips: [{ id: 'v1', name: 'Alpes', stageIds: ['r1', 'x'], startDate: '2025-07-01', maxHoursPerDay: 6, createdAt: 1, updatedAt: 2 }],
  photos: [{ id: 'p1', ownerKind: 'route', ownerId: 'r1', blob: jpeg(1), thumb: jpeg(2), lngLat: [7.19, 47.2], caption: 'Vue', takenAt: 9 }],
  marks: [{ id: 'm1', kind: 'danger', lngLat: [7.2, 47.21], note: 'Ravin à gauche', at: 77, eleM: 812, accuracyM: 6 }],
  settings: { theme: 'night', offRouteM: 100, routerUrl: 'https://brouter.example/brouter/' },
  garage: {
    vehicles: [{ id: 'g1', name: 'Defender', activity: '4x4', make: 'Land Rover', model: '90', icon: 'suv', color: '#112233', tankL: 60, consumption: 13 }],
    activeId: 'g1',
  },
  calibration: [{ id: 'r1', activity: '4x4', at: 7, delta: -1, shift: 0 }],
};

const bytesOf = async (blob: Blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));

describe('sauvegarde', () => {
  it('conserve les manœuvres lors de la sauvegarde et de la restauration', async () => {
    const coords = route.legs![0].coords;
    const turn = { lngLat: coords[1], distanceM: cumulativeM(coords)[1], command: 9, exit: 0, angle: 5 };
    const withTurn = { ...route, legs: [{ ...route.legs![0], maneuvers: [turn] }] };
    const file = await serializeBackup({ ...data, routes: [withTurn] });
    const parsed = await parseBackup(file.blob);
    expect(parsed.data.routes[0].legs?.[0].maneuvers).toEqual([turn]);
  });
  it('restitue ce qui a été sauvegardé, identifiants et dates compris', async () => {
    const file = await serializeBackup(data, Date.UTC(2025, 4, 10));
    expect(file.name).toBe('groad-sauvegarde-2025-05-10.json.gz');
    const parsed = await parseBackup(file.blob);
    expect(parsed.skipped).toBe(0);
    expect(parsed.exportedAt).toBe(Date.UTC(2025, 4, 10));
    expect(parsed.data.routes[0]).toMatchObject({ id: 'r1', name: 'Col du test', createdAt: 111, updatedAt: 222, activity: '4x4' });
    expect(parsed.data.tracks[0]).toMatchObject({ id: 't1', createdAt: 333, updatedAt: 444, activity: 'moto' });
    expect(parsed.data.tracks[0].analysis).toMatchObject({ rating: 'medium', slopes: true, unknownM: 4, split: { track: 20 } });
    expect(parsed.data.trips[0]).toMatchObject({ id: 'v1', stageIds: ['r1', 'x'], startDate: '2025-07-01' });
    expect(parsed.data.marks[0]).toEqual({ id: 'm1', kind: 'danger', lngLat: [7.2, 47.21], note: 'Ravin à gauche', at: 77, eleM: 812, accuracyM: 6 });
    const photo = parsed.data.photos[0];
    expect(photo).toMatchObject({ id: 'p1', ownerId: 'r1', caption: 'Vue', takenAt: 9, lngLat: [7.19, 47.2] });
    expect(await bytesOf(photo.blob)).toEqual(await bytesOf(data.photos[0].blob));
    expect(photo.blob.type).toBe('image/jpeg');
    expect(parsed.data.garage?.vehicles[0]).toMatchObject({ id: 'g1', tankL: 60, consumption: 13 });
    expect(parsed.data.garage?.activeId).toBe('g1');
    expect(parsed.data.calibration).toEqual([{ id: 'r1', activity: '4x4', at: 7, delta: -1, shift: 0 }]);
  });

  it("normalise l'adresse du serveur et ne reprend jamais les autorisations", async () => {
    const file = await serializeBackup({ ...data, settings: { ...data.settings, routingConsent: true, osmConsent: true } as never });
    const { data: restored } = await parseBackup(file.blob);
    expect(restored.settings).toEqual({ theme: 'night', offRouteM: 100, routerUrl: 'https://brouter.example/brouter' });
    expect(restored.settings).not.toHaveProperty('routingConsent');
    expect(sanitizeSettings({ routingConsent: true, geocodingConsent: true, weatherConsent: true })).toEqual({});
  });

  it('refuse un serveur non http(s), un thème inconnu et des seuils hors choix', () => {
    expect(sanitizeSettings({ avoidTolls: true, avoidMotorways: 'oui' })).toEqual({ avoidTolls: true });
    expect(sanitizeSettings({ routerUrl: 'javascript:alert(1)', theme: 'rose', offRouteM: 7, recordStepM: 10 })).toEqual({ recordStepM: 10 });
  });

  it('ignore les éléments invalides sans perdre les autres', async () => {
    const raw = JSON.stringify({
      format: 'groad-backup',
      version: 1,
      routes: [route, { id: '../evil', name: 'x' }, { name: 'sans id' }, route],
      tracks: 'pas une liste',
      photos: [{ id: 'p', ownerKind: 'route', ownerId: 'r1', blob: 'data:image/svg+xml;base64,PHN2Zz4=', thumb: 'x' }],
      calibration: [{ id: 'r1', activity: 'moto', at: 1, delta: 5, shift: 0 }, { id: 'r2', activity: 'moto', at: 2, delta: 1, shift: 9 }],
    });
    const parsed = await parseBackup(new Blob([raw]));
    expect(parsed.data.routes.map((r) => r.id)).toEqual(['r1']);
    expect(parsed.data.tracks).toEqual([]);
    expect(parsed.data.photos).toEqual([]);
    expect(parsed.data.calibration).toEqual([{ id: 'r2', activity: 'moto', at: 2, delta: 1, shift: 2 }]);
    expect(parsed.skipped).toBe(5);
  });

  it('rejette un fichier qui n’est pas une sauvegarde ou qui est endommagé', async () => {
    await expect(parseBackup(new Blob(['{"format":"autre","version":1}']))).rejects.toBeInstanceOf(BackupError);
    await expect(parseBackup(new Blob(['pas du json']))).rejects.toBeInstanceOf(BackupError);
    await expect(parseBackup(new Blob(['{"format":"groad-backup","version":9}']))).rejects.toBeInstanceOf(BackupError);
    const file = await serializeBackup(data);
    const bytes = new Uint8Array(await file.blob.arrayBuffer());
    await expect(parseBackup(new Blob([bytes.slice(0, Math.floor(bytes.length / 2))]))).rejects.toBeInstanceOf(BackupError);
  });

  it('relit une sauvegarde de l’ancienne version « OffRoad Nav »', async () => {
    const raw = JSON.stringify({ format: 'offroad-nav-backup', version: 1, routes: [route] });
    expect((await parseBackup(new Blob([raw]))).data.routes.map((r) => r.id)).toEqual(['r1']);
  });

  it('borne les véhicules et refuse un identifiant dangereux', () => {
    expect(sanitizeVehicle({ id: 'a', name: 'x'.repeat(200), activity: 'ssv', icon: 'ufo', color: 'red', tankL: -3, consumption: 9999 })).toEqual({
      id: 'a',
      name: 'x'.repeat(60),
      activity: '4x4',
      make: '',
      model: '',
      icon: 'suv',
      color: '#3b82f6',
    });
    expect(sanitizeVehicle({ id: 'q', name: 'Quad', activity: 'quad', icon: 'quad', color: '#3b82f6' })).toMatchObject({ activity: 'quad', icon: 'quad' });
    expect(() => sanitizeVehicle({ id: 'a b', name: 'x' })).toThrow(BackupError);
  });

  it('garde l’année du véhicule et les rappels en heures, et écarte les valeurs aberrantes', () => {
    const vehicle = sanitizeVehicle({
      id: 'fe',
      name: 'FE 350',
      activity: 'moto',
      year: 2023,
      maintenance: [
        { id: 'm1', name: 'Vidange', intervalHours: 15, intervalKm: 750, doneAt: 5, baseHours: 2, taskId: 'fe350-oil' },
        { id: 'm2', name: 'Sans fréquence' },
      ],
    });
    expect(vehicle.year).toBe(2023);
    expect(vehicle.maintenance).toEqual([{ id: 'm1', name: 'Vidange', intervalHours: 15, intervalKm: 750, doneAt: 5, baseHours: 2, taskId: 'fe350-oil' }]);
    expect(sanitizeVehicle({ id: 'a', name: 'x', year: 1700 }).year).toBeUndefined();
    expect(sanitizeVehicle({ id: 'a', name: 'x', year: 2023.5 }).year).toBeUndefined();
    expect(sanitizeVehicle({ id: 'a', name: 'x', year: '2023' }).year).toBeUndefined();
  });
});
