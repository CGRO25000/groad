import { create } from 'zustand';
import type { LngLat } from '@/lib/geo';

export interface CoordTarget {
  lngLat: LngLat;
  label: string;
}

interface CoordsState {
  // Point choisi en touchant la carte, ou trouvé par ses coordonnées, affiché sur la carte.
  target: CoordTarget | null;
  setTarget: (target: CoordTarget | null) => void;
}

export const useCoordsStore = create<CoordsState>()((set) => ({
  target: null,
  setTarget: (target) => set({ target }),
}));
