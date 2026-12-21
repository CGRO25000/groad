import { gainLoss, smooth } from '@/features/routes/stats';
import { haversineM, type LngLat } from '@/lib/geo';
import type { TrackPoint, TrackStats } from './types';

const MOVING_SPEED_MS = 0.5;
// Les pointes de vitesse du GPS sont lissées sur cette durée.
const MAX_SPEED_WINDOW_MS = 5000;
const ELEVATION_NOISE_M = 5;

// Lignes continues de la trace : une nouvelle ligne commence à chaque coupure.
export function trackLines(points: TrackPoint[], breaks: number[]): LngLat[][] {
  const cuts = new Set(breaks);
  const lines: LngLat[][] = [];
  let current: LngLat[] = [];
  points.forEach((p, i) => {
    if (cuts.has(i) && current.length > 0) {
      lines.push(current);
      current = [];
    }
    current.push([p[0], p[1]]);
  });
  if (current.length > 0) lines.push(current);
  return lines;
}

export function computeTrackStats(points: TrackPoint[], breaks: number[]): TrackStats {
  const cuts = new Set(breaks);
  let distanceM = 0;
  let durationMs = 0;
  let movingMs = 0;
  let maxSpeedMs = 0;

  // Distance cumulée à chaque point, pour mesurer la vitesse sur une fenêtre glissante dans un même tronçon.
  const cum: number[] = [];
  let segmentStart = 0;
  let windowStart = 0;

  for (let i = 0; i < points.length; i++) {
    if (i === 0 || cuts.has(i)) {
      cum.push(distanceM);
      segmentStart = i;
      windowStart = i;
      continue;
    }
    const prev = points[i - 1];
    const cur = points[i];
    const d = haversineM([prev[0], prev[1]], [cur[0], cur[1]]);
    const dt = cur[3] - prev[3];
    distanceM += d;
    cum.push(distanceM);
    if (dt > 0) {
      durationMs += dt;
      if (d / (dt / 1000) >= MOVING_SPEED_MS) movingMs += dt;
    }

    while (windowStart < i - 1 && cur[3] - points[windowStart + 1][3] >= MAX_SPEED_WINDOW_MS) windowStart++;
    const span = cur[3] - points[Math.max(windowStart, segmentStart)][3];
    if (span >= MAX_SPEED_WINDOW_MS) {
      maxSpeedMs = Math.max(maxSpeedMs, (cum[i] - cum[windowStart]) / (span / 1000));
    }
  }

  const known = points.filter((p) => p[2] !== null).length;
  let ascentM: number | null = null;
  let descentM: number | null = null;
  if (known >= 2 && known >= points.length / 2) {
    let last = points.find((p) => p[2] !== null)![2]!;
    const ele = points.map((p) => (last = p[2] ?? last));
    const { ascent, descent } = gainLoss(smooth(ele, 2), ELEVATION_NOISE_M);
    ascentM = ascent;
    descentM = descent;
  }

  return {
    distanceM,
    durationS: durationMs / 1000,
    movingS: movingMs / 1000,
    avgSpeedMs: movingMs > 0 ? distanceM / (movingMs / 1000) : null,
    maxSpeedMs,
    ascentM,
    descentM,
  };
}
