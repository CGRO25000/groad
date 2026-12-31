import type { Nogo } from '@/features/routing/brouter';
import { cumulativeM, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';

// Deux points à cette distance l'un de l'autre sont sur la même route.
export const SAME_ROAD_M = 30;
// Près du départ et de l'arrivée d'un tronçon, la route déjà prise est tolérée : on y passe forcément.
export const ENDPOINT_GRACE_M = 1500;
// Un chevauchement plus court n'est pas gênant (carrefour, traversée).
export const MIN_OVERLAP_M = 400;
const SAMPLE_M = 40;
const CELL_M = 60;
const M_PER_DEG = 111_195;

export interface OverlapRange {
  fromM: number;
  toM: number;
}

// Points déjà parcourus, rangés par case de 60 m pour retrouver vite ceux qui sont tout près d'un autre.
export class RoadIndex {
  private readonly cells = new Map<string, LngLat[]>();

  private key(point: LngLat, dx = 0, dy = 0): string {
    const y = Math.floor((point[1] * M_PER_DEG) / CELL_M) + dy;
    const x = Math.floor((point[0] * M_PER_DEG * Math.cos((point[1] * Math.PI) / 180)) / CELL_M) + dx;
    return `${y},${x}`;
  }

  add(coords: LngLat[]): void {
    for (const point of sampleAlong(coords, SAMPLE_M).points) {
      const key = this.key(point);
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(point);
      else this.cells.set(key, [point]);
    }
  }

  near(point: LngLat, withinM = SAME_ROAD_M): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = this.cells.get(this.key(point, dx, dy));
        if (bucket?.some((p) => haversineM(p, point) <= withinM)) return true;
      }
    }
    return false;
  }
}

// Points tous les `stepM` mètres le long d'une ligne, avec leur distance depuis le début.
export function sampleAlong(coords: LngLat[], stepM: number): { points: LngLat[]; along: number[]; totalM: number } {
  if (coords.length === 0) return { points: [], along: [], totalM: 0 };
  const cum = cumulativeM(coords);
  const totalM = cum[cum.length - 1] ?? 0;
  const points: LngLat[] = [];
  const along: number[] = [];
  for (let m = 0; m < totalM; m += stepM) {
    points.push(interpolateAlong(coords, cum, m));
    along.push(m);
  }
  points.push(coords[coords.length - 1]);
  along.push(totalM);
  return { points, along, totalM };
}

// Portions d'un tronçon qui reprennent une route déjà utilisée (hors abords du départ et de l'arrivée).
export function overlapRanges(coords: LngLat[], index: RoadIndex, graceM = ENDPOINT_GRACE_M, minLenM = MIN_OVERLAP_M): OverlapRange[] {
  const { points, along, totalM } = sampleAlong(coords, SAMPLE_M);
  const ranges: OverlapRange[] = [];
  let start: number | null = null;
  let last = 0;
  const close = () => {
    if (start !== null && last - start >= minLenM) ranges.push({ fromM: start, toM: last });
    start = null;
  };
  points.forEach((point, i) => {
    const m = along[i];
    const repeated = m > graceM && totalM - m > graceM && index.near(point);
    if (repeated) {
      if (start === null) start = m;
      last = m;
    } else close();
  });
  close();
  return ranges;
}

export const repeatedM = (ranges: OverlapRange[]): number => ranges.reduce((sum, r) => sum + (r.toM - r.fromM), 0);

const NOGO_RADIUS_M = 220;
const MAX_NOGOS = 45;

// Cercles interdits le long des portions répétées : assez serrés pour former une barrière continue, en nombre limité pour tenir dans l'adresse de la requête.
export function nogosFor(coords: LngLat[], ranges: OverlapRange[], radiusM = NOGO_RADIUS_M, max = MAX_NOGOS): Nogo[] {
  if (ranges.length === 0) return [];
  const cum = cumulativeM(coords);
  const total = repeatedM(ranges);
  const spacing = Math.max(radiusM * 1.5, total / max);
  // Plus les cercles sont espacés, plus ils s'élargissent pour garder une barrière continue.
  const radius = Math.max(radiusM, Math.min(600, spacing * 0.6));
  const out: Nogo[] = [];
  for (const range of ranges) {
    for (let m = range.fromM; m <= range.toM + 1; m += spacing) out.push({ lngLat: interpolateAlong(coords, cum, Math.min(m, range.toM)), radiusM: radius });
  }
  return out.slice(0, max);
}
