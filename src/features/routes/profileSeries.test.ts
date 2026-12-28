import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { pathKey } from './usePathElevation';
import { buildSeries, eleAtDistance, usableProfile } from './profileSeries';

// Ligne droite vers l'est d'environ 1 km.
const line: LngLat[] = [[7, 47], [7.0132, 47]];

describe('échantillons du profil', () => {
  it('place chaque altitude à sa distance, lissée', () => {
    const series = buildSeries(line, 100, [500, 510, 520, 530, 540, 550, 560, 570, 580, 590, 600])!;
    expect(series.dist[0]).toBe(0);
    expect(series.dist[1]).toBe(100);
    expect(series.dist).toHaveLength(series.ele.length);
    expect(series.coords).toHaveLength(series.ele.length);
    expect(series.ele[5]).toBeCloseTo(550, 5);
  });

  it('refuse un profil trop court', () => {
    expect(buildSeries(line, 100, [500, 510])).toBeNull();
  });
});

describe('profil déjà relevé', () => {
  const profile = { stepM: 20, ele: Array.from({ length: 51 }, () => 500) };

  it('sert pour un tracé de même longueur', () => {
    expect(usableProfile(profile, 1000)).toBe(profile);
    expect(usableProfile(profile, 1015)).toBe(profile);
  });

  it('ne sert pas pour un tracé sensiblement plus long ou plus court, ni sans profil', () => {
    expect(usableProfile(profile, 1500)).toBeNull();
    expect(usableProfile(profile, 600)).toBeNull();
    expect(usableProfile(null, 1000)).toBeNull();
    expect(usableProfile({ stepM: 20, ele: [500, 501] }, 20)).toBeNull();
  });
});

describe('altitude à une distance', () => {
  const dist = [0, 100, 200, 400];
  const ele = [500, 520, 500, 600];

  it('interpole entre deux échantillons', () => {
    expect(eleAtDistance(dist, ele, 50)).toBeCloseTo(510, 5);
    expect(eleAtDistance(dist, ele, 300)).toBeCloseTo(550, 5);
  });

  it('reste aux extrémités au-delà du tracé', () => {
    expect(eleAtDistance(dist, ele, -10)).toBe(500);
    expect(eleAtDistance(dist, ele, 9999)).toBe(600);
  });
});

describe('clé de tracé', () => {
  it('distingue deux tracés et reconnaît le même', () => {
    expect(pathKey(line)).toBe(pathKey([...line]));
    expect(pathKey(line)).not.toBe(pathKey([[7, 47], [7.02, 47]]));
    expect(pathKey([])).toBe('0|||');
  });
});
