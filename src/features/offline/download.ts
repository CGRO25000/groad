import { OFFLINE_CACHE } from './cacheKey';
import { onlineFetch } from './offlineMode';
import { VECTOR_TILEJSON_URL, type TileJob } from './plan';
import type { OfflineArea } from './types';

const CONCURRENCY = 6;

export interface Progress {
  done: number;
  total: number;
  bytes: number;
  failed: number;
}

// Modèle d'adresse des tuiles vectorielles, avec la version courante du service.
export async function fetchVectorTemplate(signal: AbortSignal): Promise<string> {
  const res = await onlineFetch(VECTOR_TILEJSON_URL, { signal });
  if (!res.ok) throw new Error(`Service de cartes indisponible (${res.status}).`);
  const json = (await res.json()) as { tiles?: unknown };
  const template = Array.isArray(json.tiles) ? json.tiles[0] : undefined;
  if (typeof template !== 'string' || !template.startsWith('https://tiles.openfreemap.org/') || !template.includes('{z}')) {
    throw new Error('Réponse inattendue du service de cartes.');
  }
  return template;
}

// Espace disponible estimé (octets), ou null si le navigateur ne le dit pas.
export async function freeStorageBytes(): Promise<number | null> {
  try {
    const { quota, usage } = (await navigator.storage?.estimate?.()) ?? {};
    return quota !== undefined && usage !== undefined ? quota - usage : null;
  } catch {
    return null;
  }
}

async function fetchTile(job: TileJob, signal: AbortSignal): Promise<{ bytes: number; ok: boolean }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await onlineFetch(job.url, { signal });
      // Tuile vide (mer, zone sans données) : le serveur répond 404 ou 204, on garde la réponse pour que le cache réponde comme lui.
      if (res.ok || res.status === 404) {
        const cache = await caches.open(OFFLINE_CACHE);
        const copy = res.clone();
        await cache.put(job.key, res);
        // Taille réellement gardée (le cache stocke le corps décompressé).
        return { bytes: (await copy.blob()).size, ok: true };
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return { bytes: 0, ok: false };
}

// Télécharge les tuiles dans le cache hors ligne, six à la fois. Une annulation retire ce qui vient d'être ajouté.
export async function downloadTiles(
  jobs: TileJob[],
  signal: AbortSignal,
  onProgress: (progress: Progress) => void,
): Promise<{ keys: string[]; bytes: number; failed: number }> {
  const cache = await caches.open(OFFLINE_CACHE);
  const unique = [...new Map(jobs.map((job) => [job.key, job])).values()];
  const added: string[] = [];
  const progress: Progress = { done: 0, total: unique.length, bytes: 0, failed: 0 };
  let next = 0;
  let last = 0;

  const worker = async () => {
    while (next < unique.length && !signal.aborted) {
      const job = unique[next++];
      if (await cache.match(job.key)) {
        progress.done++;
      } else {
        const result = await fetchTile(job, signal);
        progress.done++;
        if (result.ok) {
          progress.bytes += result.bytes;
          added.push(job.key);
        } else {
          progress.failed++;
        }
      }
      const now = Date.now();
      if (now - last > 120 || progress.done === progress.total) {
        last = now;
        onProgress({ ...progress });
      }
    }
  };

  // allSettled : on attend les téléchargements en cours avant de nettoyer, sinon une tuile arrivée en retard resterait orpheline.
  const results = await Promise.allSettled(Array.from({ length: CONCURRENCY }, worker));
  const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failure || signal.aborted) {
    await Promise.all(added.map((key) => cache.delete(key)));
    throw failure?.reason ?? new DOMException('Téléchargement annulé', 'AbortError');
  }
  return { keys: unique.map((j) => j.key), bytes: progress.bytes, failed: progress.failed };
}

// Retire du cache les tuiles d'une zone, sauf celles dont une autre zone a aussi besoin.
export async function evictArea(area: OfflineArea, others: OfflineArea[]): Promise<void> {
  const keep = new Set(others.flatMap((o) => o.urls));
  const cache = await caches.open(OFFLINE_CACHE);
  await Promise.all(area.urls.filter((key) => !keep.has(key)).map((key) => cache.delete(key)));
}
