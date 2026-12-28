import { describe, expect, it } from 'vitest';
import { MAINTENANCE_TEMPLATES, maintenanceStatus, newMaintenanceItem, sanitizeMaintenance, type MaintenanceItem } from './maintenance';
import { aggregate, hoursSince, kmSince, trackVehicleId, vehicleIdFor, yearsOf, type TrackLike, type VehicleRef } from './stats';
import { describeStatus, usageLabel } from './maintenanceView';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15);

const jimny: VehicleRef = { id: 'jimny', name: 'Jimny', activity: '4x4' };
const ktm: VehicleRef = { id: 'ktm', name: 'KTM', activity: 'moto' };
const ktm2: VehicleRef = { id: 'ktm2', name: 'Husqvarna', activity: 'moto' };

const track = (id: string, activity: TrackLike['activity'], startedAt: number, km: number, extra: Partial<TrackLike> = {}): TrackLike => ({
  id,
  activity,
  startedAt,
  stats: { distanceM: km * 1000, movingS: km * 120, durationS: km * 150, ascentM: km * 10, maxSpeedMs: 20 },
  ...extra,
});

describe('véhicule d’une trace', () => {
  it('associe le véhicule actif du même type, sinon le seul de ce type', () => {
    expect(vehicleIdFor([jimny, ktm], 'ktm', 'moto')).toBe('ktm');
    expect(vehicleIdFor([jimny, ktm], 'jimny', 'moto')).toBe('ktm');
    expect(vehicleIdFor([jimny, ktm, ktm2], 'jimny', 'moto')).toBeUndefined();
    expect(vehicleIdFor([jimny], null, 'vtt')).toBeUndefined();
  });

  it('retrouve le véhicule des anciennes traces par leur type', () => {
    expect(trackVehicleId(track('a', 'moto', 1, 0), [jimny, ktm])).toBe('ktm');
    expect(trackVehicleId(track('a', 'moto', 1, 0), [jimny, ktm, ktm2])).toBeNull();
    expect(trackVehicleId(track('a', 'moto', 1, 0, { vehicleId: 'ktm2' }), [jimny, ktm, ktm2])).toBe('ktm2');
    expect(trackVehicleId(track('a', 'moto', 1, 0, { vehicleId: 'supprimé' }), [jimny, ktm])).toBe('ktm');
  });
});

describe('cumuls par année et par véhicule', () => {
  const tracks = [
    track('1', '4x4', Date.UTC(2025, 3, 2), 40),
    track('2', '4x4', Date.UTC(2026, 1, 10), 25),
    track('3', 'moto', Date.UTC(2026, 4, 1), 60),
    track('4', 'vtt', Date.UTC(2026, 4, 3), 12),
  ];

  it('liste les années, la plus récente d’abord', () => {
    expect(yearsOf(tracks)).toEqual([2026, 2025]);
  });

  it('totalise une année et répartit par véhicule du garage', () => {
    const result = aggregate(tracks, [jimny, ktm], 2026);
    expect(result.total.outings).toBe(3);
    expect(result.total.distanceM).toBe(97_000);
    expect(result.total.ascentM).toBe(970);
    const byId = Object.fromEntries(result.groups.map((g) => [g.vehicleId ?? `sans-${g.activity}`, g.totals.distanceM]));
    expect(byId).toEqual({ jimny: 25_000, ktm: 60_000, 'sans-vtt': 12_000 });
  });

  it('cumule tout et garde les véhicules sans sortie', () => {
    const result = aggregate(tracks, [jimny, ktm, ktm2], 'all');
    expect(result.total.distanceM).toBe(137_000);
    expect(result.groups.find((g) => g.vehicleId === 'ktm2')?.totals.outings).toBe(0);
    // Deux motos : la trace sans véhicule précis reste « sans véhicule ».
    expect(result.groups.find((g) => g.vehicleId === null && g.activity === 'moto')?.totals.distanceM).toBe(60_000);
  });

  it('compte les kilomètres d’un véhicule depuis une date', () => {
    expect(kmSince(tracks, [jimny, ktm], 'jimny', Date.UTC(2025, 6, 1))).toBe(25);
    expect(kmSince(tracks, [jimny, ktm], 'jimny', 0)).toBe(65);
    expect(kmSince(tracks, [jimny, ktm], 'ktm', Date.UTC(2026, 5, 1))).toBe(0);
  });

  it('compte les heures de sortie d’un véhicule depuis une date', () => {
    // 60 km de moto = 9000 s de durée dans les traces de test.
    expect(hoursSince(tracks, [jimny, ktm], 'ktm', 0)).toBeCloseTo(2.5, 5);
    expect(hoursSince(tracks, [jimny, ktm], 'ktm', Date.UTC(2026, 5, 1))).toBe(0);
  });
});

describe('rappels d’entretien', () => {
  const vidange: MaintenanceItem = { id: 'v1', name: 'Vidange', intervalKm: 10000, intervalMonths: 12, doneAt: NOW - 100 * DAY };

  it('est en ordre loin de l’échéance', () => {
    const s = maintenanceStatus(vidange, 3000, NOW);
    expect(s.state).toBe('ok');
    expect(s.remainingKm).toBe(7000);
    expect(s.ratio).toBeCloseTo(0.3, 5);
  });

  it('prévient à l’approche et signale le retard, en kilomètres comme en mois', () => {
    expect(maintenanceStatus(vidange, 9200, NOW).state).toBe('soon');
    expect(maintenanceStatus(vidange, 10001, NOW).state).toBe('overdue');
    expect(maintenanceStatus({ ...vidange, doneAt: NOW - 11.5 * 30.4375 * DAY }, 100, NOW).state).toBe('soon');
    expect(maintenanceStatus({ ...vidange, doneAt: NOW - 13 * 30.4375 * DAY }, 100, NOW).state).toBe('overdue');
  });

  it('compte les kilomètres déjà faits avant Groad', () => {
    const s = maintenanceStatus({ ...vidange, baseKm: 9500 }, 200, NOW);
    expect(s.usedKm).toBe(9700);
    expect(s.state).toBe('soon');
    expect(maintenanceStatus({ id: 'c', name: 'Chaîne', intervalKm: 500, doneAt: NOW }, 480, NOW).state).toBe('soon');
  });

  it('suit les heures de moteur, sans intervalle en km', () => {
    const filtre: MaintenanceItem = { id: 'f', name: 'Filtre à air', intervalHours: 15, doneAt: NOW - 10 * DAY };
    const ok = maintenanceStatus(filtre, 0, NOW, 5);
    expect(ok.state).toBe('ok');
    expect(ok.remainingKm).toBeNull();
    expect(ok.remainingHours).toBe(10);
    expect(ok.ratio).toBeCloseTo(1 / 3, 5);
    expect(maintenanceStatus(filtre, 0, NOW, 14).state).toBe('soon');
    expect(maintenanceStatus(filtre, 0, NOW, 15.5).state).toBe('overdue');
    expect(maintenanceStatus({ ...filtre, baseHours: 12 }, 0, NOW, 2).remainingHours).toBe(1);
  });

  it('prend l’axe le plus avancé quand km, heures et mois sont suivis', () => {
    const item: MaintenanceItem = { id: 'o', name: 'Vidange', intervalKm: 1000, intervalHours: 15, intervalMonths: 12, doneAt: NOW - 30 * DAY };
    const s = maintenanceStatus(item, 100, NOW, 14);
    expect(s.state).toBe('soon');
    expect(s.ratio).toBeCloseTo(14 / 15, 5);
    expect(maintenanceStatus(item, 1200, NOW, 1).state).toBe('overdue');
  });

  it('décrit l’échéance et l’usure sur chaque axe', () => {
    const item: MaintenanceItem = { id: 'o', name: 'Vidange', intervalKm: 1000, intervalHours: 15, doneAt: NOW };
    const s = maintenanceStatus(item, 250, NOW, 4.5);
    const plain = (text: string) => text.replace(/\s/g, ' ');
    expect(plain(usageLabel(item, s))).toBe('4,5 / 15 h · 250 / 1 000 km');
    expect(plain(describeStatus(s))).toBe('dans 10,5 h ou 750 km');
    expect(plain(describeStatus(maintenanceStatus(item, 0, NOW, 16)))).toBe('dépassé de 1 h ou 1 000 km');
  });

  it('propose des entretiens pour chaque type de véhicule', () => {
    for (const list of Object.values(MAINTENANCE_TEMPLATES)) expect(list.length).toBeGreaterThan(0);
    const item = newMaintenanceItem(MAINTENANCE_TEMPLATES.moto[0], 'x1', NOW);
    expect(item).toMatchObject({ id: 'x1', name: 'Vidange moteur', intervalKm: 6000, intervalMonths: 12, doneAt: NOW });
  });

  it('relit une sauvegarde en ignorant ce qui est invalide', () => {
    const items = sanitizeMaintenance([
      { id: 'a', name: '  Vidange  ', intervalKm: 5000, intervalMonths: 12, doneAt: 5, baseKm: 100 },
      { id: 'a', name: 'doublon', intervalKm: 1 },
      { id: '../x', name: 'mauvais', intervalKm: 1 },
      { id: 'b', name: 'sans intervalle' },
      { id: 'c', name: '', intervalKm: 10 },
      { id: 'd', name: 'Pneus', intervalKm: -4 },
      null,
      'texte',
    ]);
    expect(items).toEqual([{ id: 'a', name: 'Vidange', intervalKm: 5000, intervalMonths: 12, doneAt: 5, baseKm: 100 }]);
    expect(sanitizeMaintenance('pas une liste')).toEqual([]);
  });
});
