import { create } from 'zustand';
import type { TripBundle } from './tripFile';

interface Pending {
  // Origine affichée dans la fenêtre de confirmation (nom du fichier, ou lien).
  source: string;
  bundle: TripBundle;
}

// Voyage reçu (fichier ou lien) en attente de confirmation.
interface TripImportState {
  pending: Pending | null;
  open: (pending: Pending) => void;
  close: () => void;
}

export const useTripImportStore = create<TripImportState>()((set) => ({
  pending: null,
  open: (pending) => set({ pending }),
  close: () => set({ pending: null }),
}));
