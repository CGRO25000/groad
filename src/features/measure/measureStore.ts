import { create } from 'zustand';
import type { LngLat } from '@/lib/geo';

const MAX_POINTS = 60;

interface MeasureState {
  active: boolean;
  points: LngLat[];
  start: () => void;
  stop: () => void;
  add: (point: LngLat) => void;
  undo: () => void;
  clear: () => void;
}

export const useMeasureStore = create<MeasureState>()((set) => ({
  active: false,
  points: [],
  start: () => set({ active: true, points: [] }),
  stop: () => set({ active: false, points: [] }),
  add: (point) => set((s) => (s.points.length >= MAX_POINTS ? s : { points: [...s.points, point] })),
  undo: () => set((s) => ({ points: s.points.slice(0, -1) })),
  clear: () => set({ points: [] }),
}));
