import { haversineM, type LngLat } from '@/lib/geo';
import type { PoiKind } from './poi';
import { SEARCHABLE, sortByDistance, type Found } from './poiQuery';
import { searchInTiles, searchTilesFor } from './poiTiles';

// La recherche lit les tuiles vectorielles du fond de carte (couche « lieux ») : quelques dizaines de petites tuiles,
// décodées sur l'appareil. Aucun tracé ni point n'est envoyé à un autre service ; les zones téléchargées fonctionnent hors ligne.

type Progress = (done: number, total: number) => void;

// Lieux d'une catégorie autour d'un point, du plus proche au plus loin.
export async function searchAround(kind: PoiKind, at: LngLat, radiusM: number, signal: AbortSignal, onProgress?: Progress) {
  const found = await searchInTiles(searchTilesFor([at], radiusM), new Set([kind]), signal, onProgress);
  return sortByDistance(found.filter((f) => haversineM(at, f.lngLat) <= radiusM), at);
}

// Lieux d'une catégorie à proximité du trajet.
export async function searchAlong(kind: PoiKind, line: LngLat[], radiusM: number, signal: AbortSignal, onProgress?: Progress): Promise<Found[]> {
  return searchInTiles(searchTilesFor(line, radiusM), new Set([kind]), signal, onProgress);
}

// Les lieux les plus proches d'un point, du plus près au plus loin.
export async function searchNear(at: LngLat, radiusM: number, signal: AbortSignal) {
  const found = await searchInTiles(searchTilesFor([at], radiusM), new Set(SEARCHABLE), signal);
  return sortByDistance(found.filter((f) => haversineM(at, f.lngLat) <= radiusM), at);
}
