import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

export interface Shown {
  kind: 'route' | 'track';
  id: string;
}

// Un seul parcours ou une seule trace est affiché à la fois sur la carte.
interface DisplayState {
  shown: Shown | null;
  show: (kind: Shown['kind'], id: string) => void;
  hide: () => void;
}

export const useDisplayStore = create<DisplayState>()(
  persist(
    (set) => ({
      shown: null,
      show: (kind, id) => set({ shown: { kind, id } }),
      hide: () => set({ shown: null }),
    }),
    { name: storageKey('display'), version: 1, partialize: (s) => ({ shown: s.shown }) },
  ),
);

export const isShown = (shown: Shown | null, kind: Shown['kind'], id: string): boolean =>
  shown?.kind === kind && shown.id === id;
