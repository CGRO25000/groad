import { describe, expect, it } from 'vitest';
import { haversineM, type LngLat } from '@/lib/geo';
import { cameraAim, flyDurationS, flyPath, flyZoom, groundSpeedMs, lookAheadM, realSpeedMs, trailTo } from './flyoverMath';

// Ligne droite vers l'est, 20 points tous les ~100 m.
const line: LngLat[] = Array.from({ length: 20 }, (_, i) => [7 + i * 0.0013, 47]);

describe('vitesse du survol', () => {
  it('prend la vitesse moyenne du parcours, ou une vitesse plausible à défaut', () => {
    expect(realSpeedMs(10_000, 1000)).toBeCloseTo(10, 5);
    expect(realSpeedMs(undefined, 1000)).toBeGreaterThan(5);
    expect(realSpeedMs(10_000, 0)).toBeGreaterThan(5);
    expect(realSpeedMs(1_000_000, 10)).toBe(40);
  });

  it('multiplie la vitesse réelle', () => {
    expect(groundSpeedMs(100_000, 10, 60)).toBeCloseTo(600, 5);
    expect(flyDurationS(100_000, 600)).toBeCloseTo(166.7, 0);
  });

  it('ralentit sur un parcours court pour que le film dure au moins une dizaine de secondes', () => {
    const ground = groundSpeedMs(2000, 10, 120);
    expect(flyDurationS(2000, ground)).toBeGreaterThanOrEqual(12);
  });

  it('plafonne la vitesse sur une longue distance', () => {
    expect(groundSpeedMs(2_000_000, 30, 120)).toBe(1500);
  });
});

describe('zoom du survol', () => {
  it('s’éloigne à mesure que la vitesse augmente', () => {
    expect(flyZoom(10)).toBeGreaterThan(flyZoom(300));
    expect(flyZoom(300)).toBeGreaterThan(flyZoom(1200));
    expect(flyZoom(1e6)).toBe(flyZoom(1500));
  });

  it('vise plus loin devant quand le zoom diminue', () => {
    expect(lookAheadM(14)).toBeCloseTo(2 * lookAheadM(15), 5);
  });
});

describe('tracé du survol', () => {
  it('garde le tracé complet pour les distances et allège celui que l’on redessine', () => {
    const path = flyPath(line);
    expect(path.coords).toHaveLength(line.length);
    expect(path.cum).toHaveLength(line.length);
    expect(path.trail.coords).toHaveLength(2);
    expect(path.trail.coords[0]).toEqual(line[0]);
    expect(path.trail.coords.at(-1)).toEqual(line.at(-1));
    expect(path.trail.cum.at(-1)).toBeCloseTo(path.totalM, 5);
    expect(path.totalM).toBeCloseTo(haversineM(line[0], line.at(-1)!), 0);
  });

  it('cadre un point devant le véhicule, dans le sens du tracé', () => {
    const path = flyPath(line);
    const aim = cameraAim(path, 0, 15);
    expect(aim.bearing).toBeCloseTo(90, 0);
    expect(haversineM(path.coords[0], aim.center)).toBeCloseTo(lookAheadM(15), -1);
  });

  it('finit sur le dernier point sans dépasser le tracé', () => {
    const path = flyPath(line);
    const aim = cameraAim(path, path.totalM, 15);
    expect(aim.center[0]).toBeCloseTo(line.at(-1)![0], 6);
    expect(Number.isFinite(aim.bearing)).toBe(true);
  });

  it('renvoie la partie parcourue jusqu’à la position exacte', () => {
    const path = flyPath([[7, 47], [7.01, 47], [7.01, 47.01]]);
    const half = path.cum[1] / 2;
    const trail = trailTo(path, half);
    expect(trail).toHaveLength(2);
    expect(trail[0]).toEqual([7, 47]);
    expect(trail[1][0]).toBeCloseTo(7.005, 4);

    const past = trailTo(path, path.cum[1] + 100);
    expect(past).toHaveLength(3);
    expect(past[1]).toEqual([7.01, 47]);
    expect(trailTo(path, path.totalM + 500).at(-1)).toEqual([7.01, 47.01]);
  });
});
