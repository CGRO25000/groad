import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import {
  BASE_IDS,
  DEFAULT_BASE,
  DEFAULT_OVERLAYS,
  DEFAULT_RESTRICTED_MODE,
  OVERLAY_IDS,
  RESTRICTED_MODES,
  type BaseId,
  type OverlayId,
  type OverlayState,
  type RestrictedMode,
} from './catalog';

interface LayersState {
  base: BaseId;
  overlays: OverlayState;
  // Pour qui la couche « accès restreint » signale les voies fermées.
  restrictedMode: RestrictedMode;
  setBase: (base: BaseId) => void;
  toggleOverlay: (id: OverlayId) => void;
  setRestrictedMode: (mode: RestrictedMode) => void;
  // Affiche ou masque la couche « accès restreint » ; à l'affichage, elle se règle sur le type de véhicule demandé.
  showRestricted: (on: boolean, mode?: RestrictedMode) => void;
}

export const useLayersStore = create<LayersState>()(
  persist(
    (set) => ({
      base: DEFAULT_BASE,
      overlays: DEFAULT_OVERLAYS,
      restrictedMode: DEFAULT_RESTRICTED_MODE,
      setBase: (base) => set({ base }),
      toggleOverlay: (id) => set((s) => ({ overlays: { ...s.overlays, [id]: !s.overlays[id] } })),
      setRestrictedMode: (restrictedMode) => set({ restrictedMode }),
      showRestricted: (on, mode) =>
        set((s) => ({ overlays: { ...s.overlays, restricted: on }, restrictedMode: on && mode ? mode : s.restrictedMode })),
    }),
    {
      name: storageKey('layers'),
      version: 1,
      partialize: (s) => ({ base: s.base, overlays: s.overlays, restrictedMode: s.restrictedMode }),
      // Ignore les identifiants inconnus d'une version précédente.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<LayersState, 'base' | 'overlays' | 'restrictedMode'>>;
        const overlays = { ...DEFAULT_OVERLAYS };
        for (const id of OVERLAY_IDS) if (typeof p.overlays?.[id] === 'boolean') overlays[id] = p.overlays[id];
        const base = BASE_IDS.includes(p.base as BaseId) ? (p.base as BaseId) : DEFAULT_BASE;
        const restrictedMode = RESTRICTED_MODES.includes(p.restrictedMode as RestrictedMode) ? (p.restrictedMode as RestrictedMode) : DEFAULT_RESTRICTED_MODE;
        return { ...current, base, overlays, restrictedMode };
      },
    },
  ),
);
