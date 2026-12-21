import { loadProfiles, markPurged, pendingPurge, removeNamespaceKeys } from './accounts';

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('base ouverte ailleurs'));
  });
}

// Efface les données des profils supprimés. À lancer avant tout chargement des stores ; un échec est retenté au démarrage suivant.
export async function purgeDeletedProfiles(): Promise<void> {
  const queue = pendingPurge(localStorage);
  if (queue.length === 0) return;
  const kept = new Set(loadProfiles(localStorage).map((p) => p.ns));
  const done: string[] = [];
  for (const ns of queue) {
    if (kept.has(ns)) {
      done.push(ns);
      continue;
    }
    try {
      await deleteDatabase(ns);
      await deleteDatabase(`${ns}-handles`);
      removeNamespaceKeys(localStorage, ns);
      done.push(ns);
    } catch {
      /* retenté au prochain démarrage */
    }
  }
  markPurged(localStorage, done);
  // Le cache de cartes est commun à tous les profils : il ne part qu'avec le dernier.
  if (kept.size === 0 && typeof caches !== 'undefined') await Promise.all(['offroad-offline', 'offroad-flags'].map((name) => caches.delete(name).catch(() => false)));
}
