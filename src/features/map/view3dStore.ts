import { create } from 'zustand';

export const DEFAULT_PITCH = 60;
export const MAX_PITCH = 75;
const MIN_PITCH = 20;

interface View3dState {
  on: boolean;
  // Inclinaison choisie en 3D (modifiable à deux doigts), en degrés.
  pitch: number;
  setOn: (on: boolean) => void;
  toggle: () => void;
  setPitch: (pitch: number) => void;
}

export const useView3dStore = create<View3dState>()((set) => ({
  on: false,
  pitch: DEFAULT_PITCH,
  setOn: (on) => set({ on }),
  toggle: () => set((s) => ({ on: !s.on })),
  setPitch: (pitch) => set({ pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, Math.round(pitch))) }),
}));
