import type { LngLat } from '@/lib/geo';
import { ACTIVITY_INFO } from './activities';
import { pathLengthM } from './geometry';
import type { Activity, RouteStats } from './types';

export function smooth(values: number[], radius = 1): number[] {
  return values.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      sum += values[j];
      count++;
    }
    return sum / count;
  });
}

// Cumule les variations supérieures au seuil, pour ne pas compter le bruit du modèle de terrain.
export function gainLoss(ele: number[], thresholdM = 3): { ascent: number; descent: number } {
  let ascent = 0;
  let descent = 0;
  if (ele.length === 0) return { ascent, descent };
  let ref = ele[0];
  for (const v of ele) {
    const d = v - ref;
    if (d >= thresholdM) {
      ascent += d;
      ref = v;
    } else if (d <= -thresholdM) {
      descent -= d;
      ref = v;
    }
  }
  return { ascent, descent };
}

export function estimateDurationS(activity: Activity, distanceM: number, ascentM: number | null): number {
  const { speedKmh, climbMh } = ACTIVITY_INFO[activity];
  const moving = distanceM / 1000 / speedKmh;
  const climbing = climbMh && ascentM ? ascentM / climbMh : 0;
  return (moving + climbing) * 3600;
}

export function computeStats(coords: LngLat[], activity: Activity, ele: number[] | null): RouteStats {
  const distanceM = pathLengthM(coords);
  if (!ele || ele.length === 0) {
    return {
      distanceM,
      ascentM: null,
      descentM: null,
      minEleM: null,
      maxEleM: null,
      durationS: estimateDurationS(activity, distanceM, null),
    };
  }
  const smoothed = smooth(ele);
  const { ascent, descent } = gainLoss(smoothed);
  return {
    distanceM,
    ascentM: ascent,
    descentM: descent,
    minEleM: Math.min(...smoothed),
    maxEleM: Math.max(...smoothed),
    durationS: estimateDurationS(activity, distanceM, ascent),
  };
}
