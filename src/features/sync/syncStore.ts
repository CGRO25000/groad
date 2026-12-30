import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

interface SyncState {
  // Code de synchronisation de cet appareil ; null tant qu'aucun n'est créé ou saisi. C'est un secret : il ne quitte pas l'appareil.
  code: string | null;
  lastPushAt: number | null;
  lastPullAt: number | null;
  setCode: (code: string | null) => void;
  markPush: (at: number) => void;
  markPull: (at: number) => void;
}

export const useSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      code: null,
      lastPushAt: null,
      lastPullAt: null,
      setCode: (code) => set({ code, lastPushAt: null, lastPullAt: null }),
      markPush: (lastPushAt) => set({ lastPushAt }),
      markPull: (lastPullAt) => set({ lastPullAt }),
    }),
    { name: storageKey('sync'), version: 1 },
  ),
);
