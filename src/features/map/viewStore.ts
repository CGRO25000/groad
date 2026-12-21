import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { LngLat } from '@/lib/geo';

export interface Viewport {
  center: LngLat;
  zoom: number;
  bearing: number;
}

interface ViewState extends Viewport {
  setView: (view: Viewport) => void;
}

export const useViewStore = create<ViewState>()(
  persist(
    (set) => ({
      center: [8.2, 46.8],
      zoom: 7,
      bearing: 0,
      setView: (view) => set(view),
    }),
    {
      name: storageKey('view'),
      version: 1,
      partialize: (s) => ({ center: s.center, zoom: s.zoom, bearing: s.bearing }),
    },
  ),
);
