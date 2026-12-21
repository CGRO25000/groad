import { create } from 'zustand';
import type { Poi } from './poi';
import type { Found } from './poiQuery';

// Où un lieu trouvé est ajouté : un parcours enregistré, ou le parcours en cours de création.
export type PoiTarget = { routeId: string } | { editor: true };

// Lieu touché sur la carte : un résultat de recherche, ou un point d'intérêt d'un parcours (routeId null = parcours en cours de création).
export type PoiFocus = { origin: 'result'; id: string } | { origin: 'saved'; poi: Poi; routeId: string | null };

interface PoiMapState {
  // Résultats de la dernière recherche, affichés sur la carte avec le symbole de leur catégorie ; ils y restent quand le panneau se ferme.
  results: Found[];
  target: PoiTarget | null;
  // Vrai tant que le panneau de recherche est ouvert (sa liste affiche alors les résultats).
  finderOpen: boolean;
  focus: PoiFocus | null;
  setResults: (results: Found[], target: PoiTarget | null) => void;
  setFinderOpen: (finderOpen: boolean) => void;
  setFocus: (focus: PoiFocus | null) => void;
}

export const usePoiMapStore = create<PoiMapState>()((set) => ({
  results: [],
  target: null,
  finderOpen: false,
  focus: null,
  setResults: (results, target) => set((s) => ({ results, target: results.length > 0 ? target : null, focus: s.focus?.origin === 'result' ? null : s.focus })),
  setFinderOpen: (finderOpen) => set({ finderOpen }),
  setFocus: (focus) => set({ focus }),
}));
