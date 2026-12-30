import { describe, expect, it } from 'vitest';
import { MAX_TILES, planZone, zoneRadii, ZONE_RADII_M } from './plan';

const TEMPLATE = 'https://tiles.openfreemap.org/planet/version/{z}/{x}/{y}.pbf';
const SONCEBOZ: [number, number] = [7.1, 47.2];

describe('zone hors ligne', () => {
  it('prend au moins le rayon du couloir de parcours à chaque zoom, et le rayon demandé aux grands zooms', () => {
    const radii = zoneRadii(10_000);
    expect(radii.vector[14]).toBe(10_000);
    expect(radii.vector[5]).toBe(40_000);
    expect(radii.dem[13]).toBe(10_000);
    expect(radii.dem[15]).toBeUndefined();
  });

  it('couvre le routeur local : des tuiles du zoom 14 autour du centre', () => {
    const plan = planZone(SONCEBOZ, 5000, TEMPLATE, false);
    expect(plan.tooLarge).toBe(false);
    expect(plan.relief).toBe(0);
    expect(plan.jobs.some((j) => j.url.includes('/14/'))).toBe(true);
    // Le centre est dans une tuile demandée à chaque zoom.
    for (const z of [8, 10, 12, 14]) expect(plan.jobs.some((j) => j.url.includes(`/${z}/`))).toBe(true);
  });

  it('grossit avec le rayon et ajoute le relief à la demande', () => {
    const small = planZone(SONCEBOZ, 5000, TEMPLATE, false);
    const big = planZone(SONCEBOZ, 20_000, TEMPLATE, false);
    const withRelief = planZone(SONCEBOZ, 20_000, TEMPLATE, true);
    expect(big.vector).toBeGreaterThan(small.vector * 3);
    expect(withRelief.relief).toBeGreaterThan(0);
    expect(withRelief.estimateBytes).toBeGreaterThan(big.estimateBytes);
  });

  it('reste sous le plafond de tuiles pour tous les rayons proposés', () => {
    for (const r of ZONE_RADII_M) expect(planZone(SONCEBOZ, r, TEMPLATE, true).jobs.length).toBeLessThanOrEqual(MAX_TILES);
  });
});
