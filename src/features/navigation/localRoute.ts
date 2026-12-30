import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { tileUrl, tileX, tileY, type Tile } from '@/features/offline/tiles';
import { tileTemplate } from '@/features/poi/poiTiles';
import type { Avoid } from '@/features/routing/avoid';
import type { Activity } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { runCompute } from '@/lib/compute';
import { computeLocalRoute } from './localCompute';
import { CLASSES, LocalRouteError, TILE_EXTENT, TILE_ZOOM, type LocalRoute, type RawWay } from './localRouter';

// Marge autour des deux points : un détour peut passer à côté du trajet direct.
const MARGIN_M = 1500;
const M_PER_DEG = 111_195;
const MAX_TILES = 120;
const CONCURRENCY = 6;

const CLASS_SET: ReadonlySet<string> = new Set(CLASSES);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

// Voies carrossables ou praticables d'une tuile, en coordonnées globales (voir localRouter).
export function decodeWays(buffer: ArrayBuffer, tile: Tile): RawWay[] {
  const layer = new VectorTile(new PbfReader(new Uint8Array(buffer))).layers.transportation;
  if (!layer) return [];
  const scale = TILE_EXTENT / layer.extent;
  const ways: RawWay[] = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const cls = str(feature.properties.class);
    if (feature.type !== 2 || !cls || !CLASS_SET.has(cls)) continue;
    const props = feature.properties;
    for (const ring of feature.loadGeometry()) {
      if (ring.length < 2) continue;
      ways.push({
        pts: ring.map((p): [number, number] => [tile.x * TILE_EXTENT + Math.round(p.x * scale), tile.y * TILE_EXTENT + Math.round(p.y * scale)]),
        cls,
        subclass: str(props.subclass),
        surface: str(props.surface),
        access: str(props.access),
        oneway: typeof props.oneway === 'number' ? props.oneway : undefined,
        foot: str(props.foot),
        bicycle: str(props.bicycle),
        toll: props.toll === 1 ? true : undefined,
        expressway: props.expressway === 1 ? true : undefined,
      });
    }
  }
  return ways;
}

function tilesAround(a: LngLat, b: LngLat): Tile[] {
  const lat = (a[1] + b[1]) / 2;
  const dLat = MARGIN_M / M_PER_DEG;
  const dLng = MARGIN_M / (M_PER_DEG * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const x0 = tileX(Math.min(a[0], b[0]) - dLng, TILE_ZOOM);
  const x1 = tileX(Math.max(a[0], b[0]) + dLng, TILE_ZOOM);
  const y0 = tileY(Math.max(a[1], b[1]) + dLat, TILE_ZOOM);
  const y1 = tileY(Math.min(a[1], b[1]) - dLat, TILE_ZOOM);
  const tiles: Tile[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles.push({ z: TILE_ZOOM, x, y });
  return tiles;
}

// Itinéraire calculé sur l'appareil, d'après les voies des tuiles de la carte (téléchargées pour l'usage hors ligne, ou déjà vues) :
// aucun point n'est envoyé à un service de calcul. Approximatif : il ne connaît ni les barrières ni les interdictions notées autrement que access, bicycle et foot.
export async function routeLocally(from: LngLat, to: LngLat, activity: Activity, signal: AbortSignal, avoid?: Avoid): Promise<LocalRoute> {
  const tiles = tilesAround(from, to);
  if (tiles.length > MAX_TILES) throw new LocalRouteError('Trop loin du parcours pour un calcul local.');

  const base = await tileTemplate().catch(() => {
    throw new LocalRouteError('Cartes indisponibles : téléchargez la zone (Carte hors ligne) pour pouvoir recalculer sans réseau.');
  });
  const ways: RawWay[] = [];
  let loaded = 0;
  let next = 0;
  const worker = async () => {
    while (next < tiles.length && !signal.aborted) {
      const tile = tiles[next++];
      try {
        const res = await fetch(tileUrl(base, tile), { signal });
        if (!res.ok) continue;
        ways.push(...decodeWays(await res.arrayBuffer(), tile));
        loaded++;
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker));
  if (signal.aborted) throw new DOMException('Recalcul annulé', 'AbortError');
  if (loaded === 0) throw new LocalRouteError('Zone non téléchargée : téléchargez la carte hors ligne de ce secteur pour recalculer sans réseau.');

  const found = await runCompute({ kind: 'route', ways, activity, from, to, avoid }, () => computeLocalRoute(ways, activity, from, to, avoid));
  if (signal.aborted) throw new DOMException('Recalcul annulé', 'AbortError');
  return found;
}
