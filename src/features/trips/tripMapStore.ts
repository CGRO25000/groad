import { create } from 'zustand';

// Voyage dont toutes les étapes sont tracées sur la carte, chacune de sa couleur.
interface TripMapState {
  tripId: string | null;
  show: (tripId: string) => void;
  hide: () => void;
}

export const useTripMapStore = create<TripMapState>()((set) => ({
  tripId: null,
  show: (tripId) => set({ tripId }),
  hide: () => set({ tripId: null }),
}));

// Une couleur par jour, lisibles sur les fonds de carte clairs comme sombres.
export const DAY_COLORS = ['#ea580c', '#2563eb', '#16a34a', '#9333ea', '#dc2626', '#0d9488', '#ca8a04', '#db2777'] as const;
export const dayColor = (day: number): string => DAY_COLORS[(day - 1) % DAY_COLORS.length];
