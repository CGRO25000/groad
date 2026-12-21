import { fetchElevations } from '@/features/elevation/terrarium';
import { densify, chooseStepM, pathLengthM } from '@/features/routes/geometry';
import { gainLoss, smooth } from '@/features/routes/stats';
import { bearingDeg, haversineM, type LngLat } from '@/lib/geo';

// Distance cumulée à chaque point posé (ligne droite entre deux points consécutifs).
export function cumulativeAt(points: LngLat[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineM(points[i - 1], points[i]));
  return cum;
}

export interface ElevationSummary {
  startM: number;
  endM: number;
  minM: number;
  maxM: number;
  ascentM: number;
  descentM: number;
}

// Dénivelé le long de la ligne : altitudes lissées, variations sous le bruit du modèle de terrain ignorées.
export function summarizeElevations(ele: number[]): ElevationSummary | null {
  if (ele.length < 2) return null;
  const smoothed = smooth(ele);
  const { ascent, descent } = gainLoss(smoothed);
  return { startM: ele[0], endM: ele[ele.length - 1], minM: Math.min(...smoothed), maxM: Math.max(...smoothed), ascentM: ascent, descentM: descent };
}

// Pente moyenne (%) entre les deux extrémités ; null si elles sont confondues.
export function averageGradePct(distanceM: number, startM: number, endM: number): number | null {
  return distanceM >= 10 ? ((endM - startM) / distanceM) * 100 : null;
}

export const directBearing = (points: LngLat[]): number | null => (points.length === 2 ? bearingDeg(points[0], points[1]) : null);

export async function measureElevations(points: LngLat[], signal?: AbortSignal): Promise<ElevationSummary | null> {
  if (points.length < 2) return null;
  const { coords } = densify(points, chooseStepM(pathLengthM(points)));
  const ele = await fetchElevations(coords, signal);
  // Les extrémités sont lues sur le terrain brut, pas sur la courbe lissée.
  return summarizeElevations(ele);
}
