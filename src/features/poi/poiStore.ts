import { create } from 'zustand';
import { useUiStore } from '@/app/uiStore';
import type { LngLat } from '@/lib/geo';

export interface PoiDraft {
  routeId: string;
  lngLat: LngLat;
}

// Pose d'un point d'intérêt : on touche d'abord la carte (placingFor), puis on complète la fiche (draft).
interface PoiState {
  placingFor: string | null;
  draft: PoiDraft | null;
  // La pose a commencé depuis une étape de voyage : à la fin (ajout ou abandon), le panneau Voyages se rouvre.
  returnToTrip: boolean;
  startPlacing: (routeId: string, returnToTrip?: boolean) => void;
  setDraft: (draft: PoiDraft | null) => void;
  cancel: () => void;
}

export const usePoiStore = create<PoiState>()((set, get) => ({
  placingFor: null,
  draft: null,
  returnToTrip: false,
  startPlacing: (placingFor, returnToTrip = false) => set({ placingFor, draft: null, returnToTrip }),
  setDraft: (draft) => set({ draft, placingFor: null }),
  cancel: () => {
    const back = get().returnToTrip;
    set({ placingFor: null, draft: null, returnToTrip: false });
    if (back) useUiStore.getState().togglePanel('trips');
  },
}));
