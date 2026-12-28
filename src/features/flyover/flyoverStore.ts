import { create } from 'zustand';
import { DEFAULT_FLY_SPEED, type FlySpeed } from './flyoverMath';

interface FlyoverState {
  active: boolean;
  playing: boolean;
  name: string;
  speed: FlySpeed;
  // Part du parcours déjà survolée, de 0 à 1.
  progress: number;
  totalM: number;
  // Durée du film à la vitesse choisie.
  durationS: number;
  begin: (init: { name: string; totalM: number; speed: FlySpeed; durationS: number }) => void;
  end: () => void;
}

export const useFlyoverStore = create<FlyoverState>()((set) => ({
  active: false,
  playing: false,
  name: '',
  speed: DEFAULT_FLY_SPEED,
  progress: 0,
  totalM: 0,
  durationS: 0,
  begin: (init) => set({ ...init, active: true, playing: false, progress: 0 }),
  end: () => set({ active: false, playing: false, progress: 0 }),
}));
