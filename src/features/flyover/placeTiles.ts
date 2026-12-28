import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { tilesNearLine, tileUrl, type Tile } from '@/features/offline/tiles';
import { tileTemplate } from '@/features/poi/poiTiles';
import type { LngLat } from '@/lib/geo';
import { placeClassOf, type FoundPlace } from './places';

const CONCURRENCY = 8;
const MAX_TILES = 350;
// Dans l'ordre : le couloir le plus large et le zoom le plus fin d'abord, puis de moins en moins pour les très longs parcours.
const ATTEMPTS: { z: number; radiusM: number }[] = [
  { z: 13, radiusM: 3500 },
  { z: 13, radiusM: 1500 },
  { z: 12, radiusM: 1500 },
];

// Lieux nommés d'une tuile vectorielle (couche « place » : villes, villages, hameaux, quartiers).
export function decodePlaceTile(buffer: ArrayBuffer, tile: Tile): FoundPlace[] {
  const layer = new VectorTile(new PbfReader(new Uint8Array(buffer))).layers.place;
  if (!layer) return [];
  const found: FoundPlace[] = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const cls = placeClassOf(feature.properties.class);
    const name = feature.properties.name;
    if (!cls || typeof name !== 'string' || !name.trim()) continue;
    const geometry = feature.toGeoJSON(tile.x, tile.y, tile.z).geometry;
    if (geometry.type !== 'Point') continue;
    found.push({ name: name.trim(), cls, lngLat: [geometry.coordinates[0], geometry.coordinates[1]] });
  }
  return found;
}

// Tuiles à lire pour couvrir le couloir du tracé, ou null si le parcours est trop long pour en lire autant.
export function placeTilesFor(line: LngLat[]): Tile[] | null {
  for (const { z, radiusM } of ATTEMPTS) {
    const tiles = tilesNearLine(line, radiusM, z, MAX_TILES);
    if (tiles.length <= MAX_TILES) return tiles;
  }
  return null;
}

// Lit les tuiles (en parallèle) et en extrait les lieux ; une tuile absente de la carte est ignorée, toutes injoignables est une erreur.
export async function loadPlaces(line: LngLat[], signal: AbortSignal): Promise<FoundPlace[]> {
  const tiles = placeTilesFor(line);
  if (!tiles) throw new Error('Parcours trop long pour nommer les lieux traversés.');
  const base = await tileTemplate();
  const unique = new Map<string, FoundPlace>();
  let next = 0;
  let failed = 0;

  const worker = async () => {
    while (next < tiles.length && !signal.aborted) {
      const tile = tiles[next++];
      try {
        const res = await fetch(tileUrl(base, tile), { signal });
        if (res.ok) {
          for (const place of decodePlaceTile(await res.arrayBuffer(), tile)) unique.set(`${place.cls}:${place.name}:${place.lngLat[0].toFixed(4)},${place.lngLat[1].toFixed(4)}`, place);
        } else if (res.status !== 404 && res.status !== 204) {
          failed++;
        }
      } catch (error) {
        if (signal.aborted) throw error;
        failed++;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker));
  signal.throwIfAborted();
  if (tiles.length > 0 && failed === tiles.length) throw new Error('Cartes injoignables : connexion Internet requise, ou zone non téléchargée.');
  return [...unique.values()];
}
