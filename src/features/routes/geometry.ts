import { haversineM, type LngLat } from '@/lib/geo';

// Le tracé complet, avec le segment de retour quand la boucle est fermée.
export function routeCoords(points: LngLat[], closed: boolean): LngLat[] {
  return closed && points.length >= 3 ? [...points, points[0]] : points;
}

export function pathLengthM(coords: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += haversineM(coords[i - 1], coords[i]);
  return total;
}

// Pas d'échantillonnage : environ 500 échantillons, entre 20 m et le reste.
export function chooseStepM(totalM: number): number {
  return Math.max(20, Math.ceil(totalM / 500 / 5) * 5);
}

export interface Densified {
  coords: LngLat[];
  // Distance cumulée (m) de chaque échantillon depuis le départ.
  dist: number[];
}

export function densify(coords: LngLat[], stepM: number): Densified {
  if (coords.length < 2) return { coords: [...coords], dist: coords.map(() => 0) };

  const out: LngLat[] = [coords[0]];
  const dist: number[] = [0];
  let walked = 0;
  let next = stepM;

  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const segment = haversineM(a, b);
    while (segment > 0 && next <= walked + segment) {
      const t = (next - walked) / segment;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      dist.push(next);
      next += stepM;
    }
    walked += segment;
  }

  const last = coords[coords.length - 1];
  if (walked - dist[dist.length - 1] > 0.5) {
    out.push(last);
    dist.push(walked);
  }
  return { coords: out, dist };
}

export function boundsOf(coords: LngLat[]): [LngLat, LngLat] {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lng, lat] of coords) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}
