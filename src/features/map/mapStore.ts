import type { Map as MapLibreMap } from 'maplibre-gl';
import { create } from 'zustand';

// Instance de carte partagée avec les boutons de l'interface (hors du chunk MapLibre).
interface MapState {
  map: MapLibreMap | null;
  setMap: (map: MapLibreMap | null) => void;
}

export const useMapStore = create<MapState>()((set) => ({
  map: null,
  setMap: (map) => set({ map }),
}));
