// Clé de cache d'une tuile : l'adresse des tuiles vectorielles contient la version du planisphère
// (/planet/<version>/z/x/y.pbf), qui change régulièrement ; on l'ignore pour que les tuiles téléchargées
// restent utilisables. Même règle que public/offline-tiles-sw.js.
const VECTOR_TILE = /^(https:\/\/tiles\.openfreemap\.org\/planet)\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/;

export function cacheKey(url: string): string {
  return url.replace(VECTOR_TILE, '$1/$2');
}

export const OFFLINE_CACHE = 'offroad-offline';
export const FLAGS_CACHE = 'offroad-flags';
export const OFFLINE_FLAG_KEY = '/offline-mode';
