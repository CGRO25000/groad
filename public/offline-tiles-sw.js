// Complément du service worker (chargé par Workbox via importScripts) : sert les cartes téléchargées pour l'usage hors ligne.
// Les tuiles vectorielles (OpenFreeMap), le relief (Terrarium) et les polices de la carte sont cherchés dans le cache
// « offroad-offline », rempli par l'application quand l'utilisateur télécharge la carte d'un parcours.
// Rien n'est mis en cache automatiquement, hormis le descripteur TileJSON et les polices déjà demandées.
// Les clés de cache suivent src/features/offline/cacheKey.ts.

const OFFLINE_CACHE = 'offroad-offline';
const FLAGS_CACHE = 'offroad-flags';
const OFFLINE_FLAG_KEY = '/offline-mode';

const VECTOR_TILE = /^\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/;

function classify(url) {
  if (url.hostname === 'tiles.openfreemap.org') {
    if (VECTOR_TILE.test(url.pathname)) return 'tile';
    if (url.pathname === '/planet') return 'tilejson';
    if (url.pathname.startsWith('/fonts/')) return 'font';
    return null;
  }
  if (url.hostname === 's3.amazonaws.com' && url.pathname.startsWith('/elevation-tiles-prod/terrarium/')) return 'tile';
  return null;
}

function keyOf(url) {
  const match = url.hostname === 'tiles.openfreemap.org' ? VECTOR_TILE.exec(url.pathname) : null;
  return match ? `${url.origin}/planet/${match[1]}` : url.origin + url.pathname;
}

async function inOfflineMode() {
  const flags = await caches.open(FLAGS_CACHE);
  return Boolean(await flags.match(OFFLINE_FLAG_KEY));
}

const unavailable = () => new Response(null, { status: 504, statusText: 'Hors ligne : carte non téléchargée' });

async function remember(cache, key, response) {
  if (response.ok) await cache.put(key, response.clone());
  return response;
}

async function handle(request, url, kind) {
  const cache = await caches.open(OFFLINE_CACHE);
  const key = keyOf(url);
  const cached = await cache.match(key, { ignoreVary: true });

  if (kind === 'tilejson') {
    // Descripteur : réseau d'abord (version à jour), copie gardée pour démarrer sans connexion.
    if (await inOfflineMode()) return cached ?? unavailable();
    try {
      return await remember(cache, key, await fetch(request));
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  }

  if (cached) return cached;
  if (await inOfflineMode()) return unavailable();
  // Tuile absente du cache : réseau normal. Les polices vues en ligne sont gardées pour la suite.
  const response = await fetch(request);
  return kind === 'font' ? remember(cache, key, response) : response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const kind = classify(new URL(request.url));
  if (kind) event.respondWith(handle(request, new URL(request.url), kind));
});
