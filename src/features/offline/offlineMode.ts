import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import { FLAGS_CACHE, OFFLINE_FLAG_KEY } from './cacheKey';

interface OfflineModeState {
  // Mode hors ligne choisi par l'utilisateur : aucun service en ligne n'est interrogé, seules les cartes téléchargées servent.
  on: boolean;
  setOn: (on: boolean) => void;
}

export const useOfflineModeStore = create<OfflineModeState>()(
  persist(
    (set) => ({ on: false, setOn: (on) => set({ on }) }),
    { name: storageKey('offline-mode'), version: 1, partialize: (s) => ({ on: s.on }) },
  ),
);

// Vrai si l'utilisateur a choisi le mode hors ligne ou si le navigateur n'a pas de réseau.
export function isOffline(): boolean {
  return useOfflineModeStore.getState().on || (typeof navigator !== 'undefined' && !navigator.onLine);
}

// fetch qui échoue tout de suite (comme sans réseau) en mode hors ligne : les messages d'erreur existants s'appliquent.
export function onlineFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (isOffline()) return Promise.reject(new TypeError('Hors ligne'));
  return fetch(input, init);
}

// Le service worker lit ce drapeau pour ne pas aller chercher sur Internet les tuiles absentes du cache.
async function writeFlag(on: boolean): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(FLAGS_CACHE);
    if (on) await cache.put(OFFLINE_FLAG_KEY, new Response('1'));
    else await cache.delete(OFFLINE_FLAG_KEY);
  } catch {
    // Cache indisponible (navigation privée…) : le mode reste appliqué côté application.
  }
}

let started = false;

export function bootOfflineMode(): void {
  if (started) return;
  started = true;
  void writeFlag(useOfflineModeStore.getState().on);
  useOfflineModeStore.subscribe((state, previous) => {
    if (state.on !== previous.on) void writeFlag(state.on);
  });
}
