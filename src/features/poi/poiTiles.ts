import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { VECTOR_TILEJSON_URL } from '@/features/offline/plan';
import { tilesNearLine, tileUrl, type Tile } from '@/features/offline/tiles';
import type { LngLat } from '@/lib/geo';
import { POI_INFO, type PoiKind } from './poi';
import type { Found } from './poiQuery';

// Niveau de zoom où la couche « poi » des tuiles vectorielles est complète.
export const POI_ZOOM = 14;
// Au-delà, la recherche serait trop lourde : on demande un rayon plus petit.
export const MAX_SEARCH_TILES = 700;
const CONCURRENCY = 8;

// Catégorie de l'application pour un lieu de la couche « poi » (classe et sous-classe OpenMapTiles), ou null s'il n'en fait pas partie.
export function kindOfPoiClass(cls: string, subclass: string): PoiKind | null {
  switch (cls) {
    case 'fuel':
      return subclass === 'fuel' ? 'fuel' : null;
    case 'restaurant':
    case 'cafe':
    case 'fast_food':
    case 'bar':
    case 'beer':
      return 'food';
    case 'grocery':
    case 'bakery':
    case 'butcher':
      return 'shop';
    case 'shop':
      return /^(convenience|general|farm|supermarket)$/.test(subclass) ? 'shop' : null;
    case 'drinking_water':
      return 'water';
    case 'campsite':
      return 'camp';
    case 'lodging':
      return 'lodging';
    case 'attraction':
      return subclass === 'viewpoint' ? 'view' : 'visit';
    case 'museum':
    case 'castle':
    case 'monument':
    case 'ruins':
    case 'memorial':
    case 'fort':
      return 'visit';
    case 'parking':
      return subclass === 'parking' ? 'parking' : null;
    default:
      return null;
  }
}

// Lieux d'une tuile vectorielle, limités aux catégories demandées.
export function decodePoiTile(buffer: ArrayBuffer, tile: Tile, kinds: ReadonlySet<PoiKind>): Found[] {
  const layer = new VectorTile(new PbfReader(new Uint8Array(buffer))).layers.poi;
  if (!layer) return [];
  const found: Found[] = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const props = feature.properties;
    const kind = kindOfPoiClass(String(props.class ?? ''), String(props.subclass ?? ''));
    if (!kind || !kinds.has(kind)) continue;
    const geometry = feature.toGeoJSON(tile.x, tile.y, tile.z).geometry;
    const at = geometry.type === 'Point' ? geometry.coordinates : null;
    if (!at) continue;
    const lngLat: LngLat = [at[0], at[1]];
    const name = typeof props.name === 'string' && props.name ? props.name : POI_INFO[kind].label;
    found.push({ id: `${kind}:${lngLat[0].toFixed(5)},${lngLat[1].toFixed(5)}`, kind, name, lngLat });
  }
  return found;
}

let template: Promise<string> | null = null;

// Modèle d'adresse des tuiles (version courante du service). Lu par fetch simple : hors ligne, le service worker en garde une copie.
export function tileTemplate(): Promise<string> {
  template ??= fetch(VECTOR_TILEJSON_URL)
    .then(async (res) => {
      if (!res.ok) throw new Error('Service de cartes indisponible.');
      const tiles = ((await res.json()) as { tiles?: unknown }).tiles;
      const first = Array.isArray(tiles) ? tiles[0] : undefined;
      if (typeof first !== 'string' || !first.startsWith('https://tiles.openfreemap.org/')) throw new Error('Réponse inattendue du service de cartes.');
      return first;
    })
    .catch((error) => {
      template = null;
      throw error;
    });
  return template;
}

export const searchTilesFor = (line: LngLat[], radiusM: number): Tile[] => tilesNearLine(line, radiusM, POI_ZOOM, MAX_SEARCH_TILES);

// Lit les tuiles (en parallèle) et en extrait les lieux ; les tuiles absentes de la carte sont ignorées.
export async function searchInTiles(
  tiles: Tile[],
  kinds: ReadonlySet<PoiKind>,
  signal: AbortSignal,
  onProgress?: (done: number, total: number) => void,
): Promise<Found[]> {
  if (tiles.length > MAX_SEARCH_TILES) {
    throw new Error('Zone trop étendue pour cette recherche : choisissez une distance plus petite.');
  }
  const base = await tileTemplate();
  const unique = new Map<string, Found>();
  let next = 0;
  let done = 0;
  let failed = 0;

  const worker = async () => {
    while (next < tiles.length && !signal.aborted) {
      const tile = tiles[next++];
      try {
        const res = await fetch(tileUrl(base, tile), { signal });
        if (res.ok) {
          for (const place of decodePoiTile(await res.arrayBuffer(), tile, kinds)) unique.set(place.id, place);
        } else if (res.status !== 404 && res.status !== 204) {
          failed++;
        }
      } catch (error) {
        if (signal.aborted) throw error;
        failed++;
      }
      onProgress?.(++done, tiles.length);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker));
  if (signal.aborted) throw new DOMException('Recherche annulée', 'AbortError');
  if (failed > 0 && failed === tiles.length) {
    throw new Error('Cartes injoignables : connexion Internet requise, ou zone non téléchargée pour le mode hors ligne.');
  }
  return [...unique.values()];
}
