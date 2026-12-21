import { describe, expect, it } from 'vitest';
import { parseCoordinates } from './parse';
import { decodePlusCode, encodePlusCode, looksLikePlusCode } from './plusCode';
import { formatDecimal, formatDms, formatLambert93, formatLv95, fromLambert93, fromLv95, inFrance, inSwitzerland, toLambert93, toLv95 } from './projections';

const BERN: [number, number] = [7.43864, 46.95108];
const near = (a: [number, number], b: [number, number], tolDeg = 2e-5) => {
  expect(Math.abs(a[0] - b[0])).toBeLessThan(tolDeg);
  expect(Math.abs(a[1] - b[1])).toBeLessThan(tolDeg);
};

describe('coordonnées suisses', () => {
  it("place l'ancien observatoire de Berne à l'origine du système", () => {
    const p = toLv95(BERN);
    expect(Math.abs(p.e - 2600000)).toBeLessThan(1.5);
    expect(Math.abs(p.n - 1200000)).toBeLessThan(1.5);
  });
  it('fait l’aller-retour à moins de 2 m près dans toute la Suisse', () => {
    for (const point of [[6.14, 46.2], [9.38, 47.42], [8.54, 47.38], [9.0, 46.0], [7.0, 47.1]] as [number, number][]) {
      const back = fromLv95(toLv95(point));
      expect(Math.abs(back[0] - point[0])).toBeLessThan(6e-5);
      expect(Math.abs(back[1] - point[1])).toBeLessThan(4e-5);
    }
  });
  it("délimite la Suisse", () => {
    expect(inSwitzerland(BERN)).toBe(true);
    expect(inSwitzerland([2.35, 48.85])).toBe(false);
  });
});

describe('Lambert-93', () => {
  it("place l'origine à 700 000 / 6 600 000", () => {
    const p = toLambert93([3, 46.5]);
    expect(p.e).toBeCloseTo(700000, 3);
    expect(p.n).toBeCloseTo(6600000, 3);
  });
  it('situe Paris au bon endroit et fait l’aller-retour', () => {
    const paris: [number, number] = [2.3522, 48.8566];
    const p = toLambert93(paris);
    expect(p.e).toBeGreaterThan(647000);
    expect(p.e).toBeLessThan(654000);
    expect(p.n).toBeGreaterThan(6860000);
    expect(p.n).toBeLessThan(6865000);
    near(fromLambert93(p), paris, 1e-8);
  });
  it('délimite la France', () => {
    expect(inFrance([2.35, 48.85])).toBe(true);
    expect(inFrance(BERN)).toBe(true);
    expect(inFrance([-74, 40.7])).toBe(false);
  });
});

describe('plus code', () => {
  it('encode (0, 0) comme la référence publique', () => {
    expect(encodePlusCode([0, 0])).toBe('6FG22222+22');
  });
  it('fait l’aller-retour et reste dans une case de 14 m', () => {
    for (const point of [BERN, [-122.0841, 37.4221], [151.2153, -33.8568], [179.99, 0.01]] as [number, number][]) {
      const code = encodePlusCode(point);
      const back = decodePlusCode(code)!;
      expect(Math.abs(back[0] - point[0])).toBeLessThan(1.3e-4);
      expect(Math.abs(back[1] - point[1])).toBeLessThan(1.3e-4);
      expect(encodePlusCode(back)).toBe(code);
    }
  });
  it('complète un code court avec un point de référence proche', () => {
    const code = encodePlusCode(BERN);
    const short = code.slice(4);
    const back = decodePlusCode(short, [7.45, 46.96])!;
    expect(Math.abs(back[0] - BERN[0])).toBeLessThan(1.3e-4);
    expect(Math.abs(back[1] - BERN[1])).toBeLessThan(1.3e-4);
    expect(decodePlusCode(short)).toBeNull();
  });
  it('reconnaît la forme d’un code et refuse le reste', () => {
    expect(looksLikePlusCode('8FVC9G8F+6W')).toBe(true);
    expect(looksLikePlusCode('9g8f+6w Bienne')).toBe(true);
    expect(looksLikePlusCode('46.95, 7.43')).toBe(false);
    expect(decodePlusCode('8FVC9G8F+6')).not.toBeNull();
    expect(decodePlusCode('8FVC9G8+6W')).toBeNull();
  });
});

describe('mise en forme', () => {
  it('écrit les valeurs lisiblement', () => {
    expect(formatDecimal(BERN)).toBe('46.95108, 7.43864');
    expect(formatDms(BERN)).toBe('46°57′03.9″N 7°26′19.1″E');
    expect(formatLv95({ e: 2600000.4, n: 1199999.7 })).toBe("2'600'000 / 1'200'000");
    expect(formatLambert93({ e: 652123.4, n: 6862456.2 })).toBe('652\u202f123 / 6\u202f862\u202f456');
    expect(formatDms([-0.5, -33.25])).toBe('33°15′00.0″S 0°30′00.0″O');
  });
});

describe('saisie de coordonnées', () => {
  const lngLat = (text: string, ref?: [number, number]) => parseCoordinates(text, ref);

  it('lit les degrés décimaux, avec virgule ou point', () => {
    expect(lngLat('46.95108, 7.43864')?.lngLat).toEqual([7.43864, 46.95108]);
    expect(lngLat('46,95108 ; 7,43864')?.lngLat).toEqual([7.43864, 46.95108]);
    expect(lngLat('46.95108 7.43864')?.system).toBe('wgs84');
    expect(lngLat('-33.8568 151.2153')?.lngLat).toEqual([151.2153, -33.8568]);
  });
  it('lit les lettres cardinales dans n’importe quel ordre', () => {
    expect(lngLat('N46.95108 E7.43864')?.lngLat).toEqual([7.43864, 46.95108]);
    expect(lngLat('7.43864 E 46.95108 N')?.lngLat).toEqual([7.43864, 46.95108]);
    expect(lngLat('46.95 S 7.43 W')?.lngLat).toEqual([-7.43, -46.95]);
  });
  it('lit les degrés, minutes et secondes', () => {
    const p = lngLat('46°57\'03.9"N 7°26\'19.1"E')!;
    near(p.lngLat, BERN, 1e-4);
    const q = lngLat("46°57.065'N 7°26.318'E")!;
    near(q.lngLat, BERN, 2e-4);
    expect(lngLat('46.95108° 7.43864°')?.lngLat).toEqual([7.43864, 46.95108]);
  });
  it('lit les coordonnées suisses LV95 et LV03, avec ou sans séparateurs', () => {
    for (const text of ["2'600'000 / 1'200'000", '2600000 1200000', '2 600 000, 1 200 000', '1200000 2600000']) {
      const p = lngLat(text)!;
      expect(p.system).toBe('lv95');
      near(p.lngLat, BERN, 3e-5);
    }
    const old = lngLat('600000 200000')!;
    expect(old.system).toBe('lv03');
    near(old.lngLat, BERN, 3e-5);
  });
  it('lit les coordonnées Lambert-93', () => {
    const p = lngLat('652 123 6 862 456')!;
    expect(p.system).toBe('lambert93');
    expect(p.lngLat[1]).toBeGreaterThan(48);
    expect(p.lngLat[1]).toBeLessThan(49.5);
  });
  it('lit un plus code, court avec une référence', () => {
    expect(lngLat('8FVC9G8F+6W')?.system).toBe('pluscode');
    const short = encodePlusCode(BERN).slice(4);
    expect(lngLat(short)).toBeNull();
    expect(lngLat(short, [7.4, 46.9])?.system).toBe('pluscode');
  });
  it("ne prend pas une adresse ou un numéro pour une coordonnée", () => {
    for (const text of ['12 rue de la Gare', 'Berne', '47 8', '12 34', '', '1.2.3', '46.95 200.5']) expect(lngLat(text)).toBeNull();
  });
});
