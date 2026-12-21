import type { LngLat } from '@/lib/geo';
import { TERRARIUM_URL } from '@/features/map/style/sources';

const TILE = 256;
const MAX_CACHED_TILES = 48;

export class ElevationUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Altitudes indisponibles', { cause });
    this.name = 'ElevationUnavailableError';
  }
}

export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

// Position en pixels dans la mosaïque monde au zoom z (projection Web Mercator).
export function worldPixel(lng: number, lat: number, z: number): { x: number; y: number } {
  const size = 2 ** z * TILE;
  const s = Math.sin((Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size,
  };
}

// Plus grand zoom (≤ maxZ) pour lequel le tracé tient dans maxTiles tuiles.
export function chooseZoom(coords: LngLat[], maxTiles = 16, maxZ = 13, minZ = 6): number {
  for (let z = maxZ; z > minZ; z--) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [lng, lat] of coords) {
      const p = worldPixel(lng, lat, z);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const tiles = (Math.floor(x1 / TILE) - Math.floor(x0 / TILE) + 1) * (Math.floor(y1 / TILE) - Math.floor(y0 / TILE) + 1);
    if (tiles <= maxTiles) return z;
  }
  return minZ;
}

// Interpolation bilinéaire dans une grille 256×256 (px, py en pixels de la tuile, centres de pixels à .0).
export function sampleBilinear(grid: Float32Array, px: number, py: number): number {
  const clamp = (v: number) => Math.max(0, Math.min(TILE - 1, v));
  const x = clamp(px);
  const y = clamp(py);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(TILE - 1, x0 + 1);
  const y1 = Math.min(TILE - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const top = grid[y0 * TILE + x0] * (1 - fx) + grid[y0 * TILE + x1] * fx;
  const bottom = grid[y1 * TILE + x0] * (1 - fx) + grid[y1 * TILE + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

const tileCache = new Map<string, Promise<Float32Array>>();

async function decodeTile(blob: Blob): Promise<Float32Array> {
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, TILE, TILE);
  const grid = new Float32Array(TILE * TILE);
  for (let i = 0; i < grid.length; i++) grid[i] = decodeTerrarium(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return grid;
}

function loadTile(z: number, x: number, y: number): Promise<Float32Array> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const url = TERRARIUM_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then(decodeTile);

  tileCache.set(key, promise);
  promise.catch(() => tileCache.delete(key));
  if (tileCache.size > MAX_CACHED_TILES) tileCache.delete(tileCache.keys().next().value!);
  return promise;
}

// Altitude (m) en chaque coordonnée, lue dans les tuiles Terrarium (mêmes données que le relief affiché).
export async function fetchElevations(coords: LngLat[], signal?: AbortSignal): Promise<number[]> {
  const z = chooseZoom(coords);
  const samples = coords.map(([lng, lat]) => worldPixel(lng, lat, z));
  const keys = new Set(samples.map((s) => `${Math.floor(s.x / TILE)}/${Math.floor(s.y / TILE)}`));

  const tiles = new Map<string, Float32Array>();
  try {
    await Promise.all(
      [...keys].map(async (key) => {
        const [tx, ty] = key.split('/').map(Number);
        tiles.set(key, await loadTile(z, tx, ty));
      }),
    );
  } catch (error) {
    throw new ElevationUnavailableError(error);
  }
  signal?.throwIfAborted();

  return samples.map((s) => {
    const tx = Math.floor(s.x / TILE);
    const ty = Math.floor(s.y / TILE);
    return sampleBilinear(tiles.get(`${tx}/${ty}`)!, s.x - tx * TILE - 0.5, s.y - ty * TILE - 0.5);
  });
}
