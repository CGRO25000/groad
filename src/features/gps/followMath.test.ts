import { describe, expect, it } from 'vitest';
import { haversineM } from '@/lib/geo';
import { autoZoom, deadReckon, restPadding, smoothAngle, smoothFactor, smoothPoint, smoothValue } from './followMath';

describe('lissage', () => {
  it('se rapproche de la cible sans la dépasser, quel que soit le pas de temps', () => {
    let v = 0;
    for (let i = 0; i < 60; i++) v = smoothValue(v, 10, 1 / 30, 0.5);
    expect(v).toBeGreaterThan(8);
    expect(v).toBeLessThan(10);
    expect(smoothValue(0, 10, 100, 0.5)).toBeCloseTo(10, 5);
    expect(smoothFactor(0, 0.5)).toBe(0);
  });

  it('donne le même résultat en un grand pas ou en deux petits', () => {
    const one = smoothValue(0, 10, 0.4, 0.5);
    const two = smoothValue(smoothValue(0, 10, 0.2, 0.5), 10, 0.2, 0.5);
    expect(two).toBeCloseTo(one, 6);
  });

  it('tourne par le plus court chemin', () => {
    expect(smoothAngle(350, 10, 100, 0.5)).toBeCloseTo(10, 3);
    const half = smoothAngle(350, 10, 0.35, 0.5);
    expect(half > 350 || half < 10).toBe(true);
    expect(smoothAngle(10, 350, 100, 0.5)).toBeCloseTo(350, 3);
  });

  it('lisse une position', () => {
    const [lng, lat] = smoothPoint([7, 47], [7.001, 47.001], 100, 0.2);
    expect(lng).toBeCloseTo(7.001, 6);
    expect(lat).toBeCloseTo(47.001, 6);
  });
});

describe('estimation de position', () => {
  it('avance de vitesse × durée dans la direction du cap', () => {
    const next = deadReckon([7, 47], 90, 10, 2);
    expect(haversineM([7, 47], next)).toBeCloseTo(20, 0);
    expect(next[0]).toBeGreaterThan(7);
    expect(next[1]).toBeCloseTo(47, 4);
  });

  it("ne bouge pas à l'arrêt", () => {
    expect(deadReckon([7, 47], 90, 0, 5)).toEqual([7, 47]);
  });
});

describe('zoom selon la vitesse', () => {
  it('élargit la vue quand on va plus vite, sans jamais la resserrer', () => {
    const zooms = [0, 5, 10, 15, 20, 30, 40].map((ms) => autoZoom(ms));
    for (let i = 1; i < zooms.length; i++) expect(zooms[i]).toBeLessThanOrEqual(zooms[i - 1]);
    expect(autoZoom(null)).toBe(autoZoom(0));
    expect(autoZoom(100)).toBeGreaterThanOrEqual(14);
  });

  it('interpole entre les paliers', () => {
    expect(autoZoom(20 / 3.6)).toBeCloseTo(17.25, 2);
  });
});

describe('marges de la caméra', () => {
  it('place le centre à la hauteur voulue de la zone visible', () => {
    for (const [canvas, sheet, rest] of [
      [800, 0, 0.7],
      [800, 300, 0.7],
      [800, 300, 0.5],
      [600, 0, 0.5],
    ] as const) {
      const { top, bottom } = restPadding(canvas, sheet, rest);
      const center = (top + (canvas - bottom)) / 2;
      expect(center).toBeCloseTo(rest * (canvas - sheet), 6);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeGreaterThanOrEqual(0);
    }
  });
});
