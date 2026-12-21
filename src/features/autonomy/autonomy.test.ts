import { describe, expect, it } from 'vitest';
import type { Vehicle } from '@/features/garage/garageStore';
import { capacityOf, pickVehicle, planStops, rangeM, resourceOf, stretches, tooLong, usableRangeM, type Stop } from './autonomy';

const stop = (id: string, km: number, offM = 0): Stop => ({ id, name: id, alongM: km * 1000, offM });
const vehicle = (patch: Partial<Vehicle>): Vehicle => ({ id: 'v', name: 'v', activity: '4x4', make: '', model: '', icon: 'suv', color: '#000000', ...patch });

describe('autonomie', () => {
  it('calcule la distance du plein et déduit la réserve', () => {
    const cap = capacityOf(vehicle({ tankL: 60, consumption: 12 }))!;
    expect(rangeM('fuel', cap, null)).toBe(500_000);
    expect(usableRangeM(500_000)).toBe(425_000);
  });

  it("convertit l'eau en distance avec l'allure du parcours", () => {
    const cap = { tankL: 2, consumption: 0.5 }; // 4 h
    expect(rangeM('water', cap, 1.25)).toBeCloseTo(18_000, 5);
    expect(rangeM('water', cap, null)).toBeNull();
  });

  it('ignore une capacité incomplète', () => {
    expect(capacityOf(vehicle({ tankL: 60 }))).toBeNull();
    expect(capacityOf(vehicle({ tankL: 0, consumption: 8 }))).toBeNull();
    expect(capacityOf(null)).toBeNull();
  });

  it('choisit le véhicule actif seulement s’il convient au type de ressource', () => {
    const car = vehicle({ id: 'car', tankL: 70, consumption: 14 });
    const bike = vehicle({ id: 'bike', activity: 'vtt', tankL: 2, consumption: 0.6 });
    expect(resourceOf('moto')).toBe('fuel');
    expect(resourceOf('rando')).toBe('water');
    expect(pickVehicle([car, bike], 'bike', '4x4')?.id).toBe('car');
    expect(pickVehicle([car, bike], 'bike', 'vtt')?.id).toBe('bike');
    expect(pickVehicle([car], 'car', 'rando')).toBeNull();
    expect(pickVehicle([vehicle({})], null, '4x4')).toBeNull();
  });

  it('découpe en tronçons, détours compris', () => {
    const all = stretches([stop('b', 80, 1000), stop('a', 30, 500), stop('hors', 999)], 120_000);
    expect(all.map((s) => Math.round(s.lengthM))).toEqual([30_500, 51_500, 41_000]);
    expect(all[0].from).toBeNull();
    expect(all[2].to).toBeNull();
    expect(tooLong(all, 45_000).map((s) => s.to?.id)).toEqual(['b']);
  });

  it('signale un parcours sans aucune station plus long que l’autonomie', () => {
    const all = stretches([], 300_000);
    expect(all).toHaveLength(1);
    expect(tooLong(all, 250_000)).toHaveLength(1);
    expect(tooLong(all, 400_000)).toHaveLength(0);
  });

  it('propose le moins de stations possible, les plus lointaines atteignables', () => {
    const candidates = [stop('c1', 60), stop('c2', 180), stop('c3', 190, 3000), stop('c4', 230), stop('c5', 120)];
    const plan = planStops([], candidates, 300_000, 130_000);
    expect(plan.stuck).toBeNull();
    // 0 -> c5 (120 km) -> c4 (230 km) ; de c4, l'arrivée est à 70 km.
    expect(plan.chosen.map((s) => s.id)).toEqual(['c5', 'c4']);
  });

  it('ne rajoute pas un lieu déjà noté sur le parcours', () => {
    const plan = planStops([stop('k', 100)], [stop('c', 190)], 300_000, 130_000);
    expect(plan.chosen.map((s) => s.id)).toEqual(['c']);
    expect(plan.stuck).toBeNull();
  });

  it('indique le tronçon infranchissable quand aucune station ne le permet', () => {
    const plan = planStops([], [stop('c', 50)], 300_000, 100_000);
    expect(plan.stuck).not.toBeNull();
    expect(plan.stuck!.fromM).toBe(50_000);
    expect(plan.stuck!.toM).toBe(300_000);
    expect(plan.chosen.map((s) => s.id)).toEqual(['c']);
  });

  it('ne demande rien quand le plein suffit', () => {
    expect(planStops([], [stop('c', 50)], 80_000, 100_000)).toEqual({ chosen: [], stuck: null });
  });
});
