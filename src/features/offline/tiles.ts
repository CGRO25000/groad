import { haversineM, type LngLat } from '@/lib/geo';

export interface Tile {
  z: number;
  x: number;
  y: number;
}

const M_PER_DEG = 111_195;
const MAX_LAT = 85.0511;

export function tileX(lng: number, z: number): number {
  const n = 2 ** z;
  return Math.min(n - 1, Math.max(0, Math.floor(((lng + 180) / 360) * n)));
}

export function tileY(lat: number, z: number): number {
  const n = 2 ** z;
  const rad = (Math.min(MAX_LAT, Math.max(-MAX_LAT, lat)) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return Math.min(n - 1, Math.max(0, Math.floor(y)));
}

export function tileOf(point: LngLat, z: number): Tile {
  return { z, x: tileX(point[0], z), y: tileY(point[1], z) };
}

export const tileUrl = (template: string, t: Tile): string =>
  template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));

// Points régulièrement espacés le long d'une ligne (au plus stepM entre deux points), extrémités comprises.
function sampleLine(line: LngLat[], stepM: number): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < line.length; i++) {
    if (i === 0) {
      out.push(line[0]);
      continue;
    }
    const a = line[i - 1];
    const b = line[i];
    const parts = Math.max(1, Math.ceil(haversineM(a, b) / stepM));
    for (let k = 1; k <= parts; k++) out.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
  }
  return out;
}

// Tuiles d'un niveau de zoom couvrant un couloir de radiusM de chaque côté d'une ligne.
// L'énumération s'arrête au-delà de limit tuiles : l'appelant compare la longueur au plafond qu'il accepte.
export function tilesNearLine(line: LngLat[], radiusM: number, z: number, limit = 20_000): Tile[] {
  if (line.length === 0) return [];
  const n = 2 ** z;
  const seen = new Set<number>();
  const tiles: Tile[] = [];
  // Un échantillon tous les ~radiusM suffit : les cases carrées qu'il couvre se recouvrent.
  for (const [lng, lat] of sampleLine(line, Math.max(100, radiusM))) {
    const dLat = radiusM / M_PER_DEG;
    const dLng = radiusM / (M_PER_DEG * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
    const x0 = tileX(lng - dLng, z);
    const x1 = tileX(lng + dLng, z);
    const y0 = tileY(lat + dLat, z);
    const y1 = tileY(lat - dLat, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const key = x * n + y;
        if (seen.has(key)) continue;
        seen.add(key);
        tiles.push({ z, x, y });
        if (tiles.length > limit) return tiles;
      }
    }
  }
  return tiles;
}
