import { describe, expect, it } from 'vitest';
import { chooseZoom, decodeTerrarium, sampleBilinear, worldPixel } from './terrarium';

describe('decodeTerrarium', () => {
  it('décode le niveau de la mer et des altitudes connues', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(131, 232, 0)).toBe(1000);
    expect(decodeTerrarium(127, 255, 128)).toBeCloseTo(-0.5);
  });
});

describe('worldPixel', () => {
  it('place l’origine au centre de la mosaïque', () => {
    const p = worldPixel(0, 0, 1);
    expect(p.x).toBeCloseTo(256);
    expect(p.y).toBeCloseTo(256);
  });

  it('double les coordonnées à chaque zoom', () => {
    const a = worldPixel(7.1, 47.2, 10);
    const b = worldPixel(7.1, 47.2, 11);
    expect(b.x).toBeCloseTo(a.x * 2, 5);
    expect(b.y).toBeCloseTo(a.y * 2, 5);
  });
});

describe('sampleBilinear', () => {
  const grid = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) grid[y * 256 + x] = x * 2 + y * 10;

  it('retrouve la valeur d’un pixel', () => {
    expect(sampleBilinear(grid, 10, 5)).toBe(70);
  });

  it('interpole entre pixels', () => {
    expect(sampleBilinear(grid, 10.5, 5)).toBeCloseTo(71);
    expect(sampleBilinear(grid, 10, 5.5)).toBeCloseTo(75);
  });

  it('reste dans la tuile aux bords', () => {
    expect(sampleBilinear(grid, -3, -3)).toBe(0);
    expect(sampleBilinear(grid, 300, 300)).toBe(grid[255 * 256 + 255]);
  });
});

describe('chooseZoom', () => {
  it('garde le zoom max pour un petit tracé', () => {
    expect(chooseZoom([[7.1, 47.2], [7.11, 47.21]])).toBe(13);
  });

  it('réduit le zoom pour un grand tracé', () => {
    expect(chooseZoom([[5, 44], [10, 48]])).toBeLessThan(10);
  });
});
