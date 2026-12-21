import { create } from 'zustand';
import type { ParsedGeoFile } from './geoFiles';

interface Pending {
  fileName: string;
  parsed: ParsedGeoFile;
}

// Fichier GPX/KML lu et en attente de confirmation (véhicule, éléments à importer).
interface ImportState {
  pending: Pending | null;
  open: (pending: Pending) => void;
  close: () => void;
}

export const useImportStore = create<ImportState>()((set) => ({
  pending: null,
  open: (pending) => set({ pending }),
  close: () => set({ pending: null }),
}));
