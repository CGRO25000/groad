import { describe, expect, it } from 'vitest';
import { appendCrumb, CRUMB_MAX_COUNT, CRUMB_STALE_MS, thin, trailLengthM, type Crumb } from './breadcrumb';
import { buildReturnTrack, sourceFrom } from './returnPath';

const fix = (lng: number, lat: number, timestamp: number, accuracy = 10) => ({ lng, lat, accuracy, timestamp });

describe("fil d'Ariane", () => {
  it('ne garde que les positions précises et éloignées de la précédente', () => {
    const first = appendCrumb([], fix(7.1, 47.2, 1000))!;
    expect(first).toHaveLength(1);
    expect(appendCrumb(first, fix(7.1, 47.2, 2000))).toBeNull();
    expect(appendCrumb(first, fix(7.1001, 47.2, 2000))).toBeNull();
    expect(appendCrumb(first, fix(7.101, 47.2, 2000, 200))).toBeNull();
    expect(appendCrumb(first, fix(7.101, 47.2, 2000))).toHaveLength(2);
  });

  it('repart de zéro après une longue interruption', () => {
    const trail: Crumb[] = [[7.1, 47.2, 1000], [7.11, 47.2, 2000]];
    const next = appendCrumb(trail, fix(7.2, 47.3, 2000 + CRUMB_STALE_MS + 1))!;
    expect(next).toEqual([[7.2, 47.3, 2000 + CRUMB_STALE_MS + 1]]);
  });

  it('éclaircit le début du fil en gardant le départ et la fin', () => {
    const trail: Crumb[] = Array.from({ length: CRUMB_MAX_COUNT + 400 }, (_, i) => [7 + i * 1e-4, 47, i]);
    const thinned = thin(trail);
    expect(thinned.length).toBeLessThanOrEqual(CRUMB_MAX_COUNT);
    expect(thinned[0]).toEqual(trail[0]);
    expect(thinned.at(-1)).toEqual(trail.at(-1));
    expect(thin(trail.slice(0, 50))).toHaveLength(50);
  });

  it('mesure la longueur du fil', () => {
    const trail: Crumb[] = [[7, 47, 0], [7.01, 47, 1], [7.02, 47, 2]];
    expect(trailLengthM(trail)).toBeGreaterThan(1500);
    expect(trailLengthM([])).toBe(0);
  });
});

describe('retour au départ', () => {
  const trail: Crumb[] = Array.from({ length: 30 }, (_, i) => [7 + i * 0.001, 47.2, i * 1000]);

  it('inverse le chemin et lui donne des horaires croissants', () => {
    const track = buildReturnTrack([[7, 47], [7.01, 47], [7.02, 47.01]], 'moto', 5000);
    expect(track.points.map((p) => [p[0], p[1]])).toEqual([[7.02, 47.01], [7.01, 47], [7, 47]]);
    expect(track.points.map((p) => p[3])).toEqual([5000, 6000, 7000]);
    expect(track.activity).toBe('moto');
    expect(track.breaks).toEqual([]);
    expect(track.stats.distanceM).toBeGreaterThan(1500);
  });

  it("utilise le fil d'Ariane, ou l'enregistrement en cours quand il y en a un", () => {
    const idle = { points: [], breaks: [], active: false, distanceM: 0 };
    const fromTrail = sourceFrom(idle, trail)!;
    expect(fromTrail.recording).toBe(false);
    expect(fromTrail.points).toHaveLength(30);

    const points: [number, number, number | null, number][] = Array.from({ length: 20 }, (_, i) => [8 + i * 0.002, 46, null, i * 1000]);
    const fromRecording = sourceFrom({ points, breaks: [], active: true, distanceM: 900 }, trail)!;
    expect(fromRecording.recording).toBe(true);
    expect(fromRecording.points[0]).toEqual([8, 46]);
  });

  it('ne propose pas de retour sur une distance trop courte', () => {
    expect(sourceFrom({ points: [], breaks: [], active: false, distanceM: 0 }, trail.slice(0, 2))).toBeNull();
    expect(sourceFrom({ points: [], breaks: [], active: false, distanceM: 0 }, [])).toBeNull();
  });
});
