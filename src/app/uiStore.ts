import { create } from 'zustand';

export type PanelId = 'layers' | 'settings' | 'routes' | 'garage' | 'coords' | 'tools' | 'stats' | 'trips' | 'live' | 'help' | 'feedback' | 'safety' | 'offline';

interface UiState {
  panel: PanelId | null;
  // Panneau réduit à son titre (mobile) pour laisser voir la carte.
  panelCollapsed: boolean;
  togglePanel: (panel: PanelId) => void;
  closePanel: () => void;
  setPanelCollapsed: (collapsed: boolean) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  panel: null,
  panelCollapsed: false,
  togglePanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel, panelCollapsed: false })),
  closePanel: () => set({ panel: null, panelCollapsed: false }),
  setPanelCollapsed: (panelCollapsed) => set({ panelCollapsed }),
}));
