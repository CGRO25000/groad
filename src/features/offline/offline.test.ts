import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { cacheKey } from './cacheKey';
import { glyphUrls, MAX_TILES, planCorridor } from './plan';

const TEMPLATE = 'https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf';
const eastKm = (km: number): LngLat => [7 + km / (111.195 * Math.cos((47 * Math.PI) / 180)), 47];

describe('clés du cache hors ligne', () => {
  it('ignore la version du planisphère dans les tuiles vectorielles', () => {
    expect(cacheKey('https://tiles.openfreemap.org/planet/20261214_190122_pt/14/8515/5749.pbf')).toBe('https://tiles.openfreemap.org/planet/14/8515/5749.pbf');
    expect(cacheKey('https://tiles.openfreemap.org/planet/20260101_000000_pt/14/8515/5749.pbf')).toBe('https://tiles.openfreemap.org/planet/14/8515/5749.pbf');
  });

  it('laisse intacts relief, descripteur et polices', () => {
    const dem = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4257/2874.png';
    expect(cacheKey(dem)).toBe(dem);
    expect(cacheKey('https://tiles.openfreemap.org/planet')).toBe('https://tiles.openfreemap.org/planet');
    expect(cacheKey('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf')).toBe('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf');
  });
});

describe('plan de téléchargement', () => {
  const line: LngLat[] = [eastKm(0), eastKm(10)];

  it('liste les tuiles vectorielles, le relief et les polices avec leur clé de cache', () => {
    const plan = planCorridor(line, TEMPLATE, true);
    expect(plan.tooLarge).toBe(false);
    expect(plan.vector).toBeGreaterThan(20);
    expect(plan.relief).toBeGreaterThan(20);
    expect(plan.glyphs).toBe(glyphUrls().length);
    expect(plan.jobs).toHaveLength(plan.vector + plan.relief + plan.glyphs);
    const vector = plan.jobs.find((j) => j.url.includes('/planet/2026'));
    expect(vector?.key).toBe(cacheKey(vector!.url));
    expect(vector?.key).not.toContain('2026');
    expect(plan.estimateBytes).toBeGreaterThan(1_000_000);
  });

  it('sans relief, ne prévoit aucune tuile d’altitude', () => {
    const plan = planCorridor(line, TEMPLATE, false);
    expect(plan.relief).toBe(0);
    expect(plan.jobs.some((j) => j.url.includes('terrarium'))).toBe(false);
  });

  it('refuse un parcours trop étendu pour un seul téléchargement', () => {
    const plan = planCorridor([eastKm(0), eastKm(3000)], TEMPLATE, true);
    expect(plan.tooLarge).toBe(true);
    expect(plan.vector + plan.relief).toBeLessThanOrEqual(MAX_TILES + 1);
  });

  it('demande les polices en latin pour les deux graisses', () => {
    expect(glyphUrls().some((u) => u.endsWith('/Noto%20Sans%20Bold/0-255.pbf'))).toBe(true);
    expect(glyphUrls().some((u) => u.endsWith('/Noto%20Sans%20Regular/256-511.pbf'))).toBe(true);
  });
});
