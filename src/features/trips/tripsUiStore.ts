import { create } from 'zustand';

export type TripTab = 'stages' | 'settings' | 'stats' | 'prep' | 'share';

// Voyage ouvert dans le panneau Voyages, onglet affiché, et étape dont le détail est déplié (il se retrouve en revenant de la carte).
interface TripsUiState {
  openId: string | null;
  tab: TripTab;
  stageOpen: string | null;
  open: (id: string, tab?: TripTab) => void;
  setTab: (tab: TripTab) => void;
  setStageOpen: (routeId: string | null) => void;
  close: () => void;
}

export const useTripsUiStore = create<TripsUiState>()((set) => ({
  openId: null,
  tab: 'stages',
  stageOpen: null,
  open: (openId, tab = 'stages') => set((s) => ({ openId, tab, stageOpen: s.openId === openId ? s.stageOpen : null })),
  setTab: (tab) => set({ tab }),
  setStageOpen: (stageOpen) => set({ stageOpen }),
  close: () => set({ openId: null }),
}));
