import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { Rating } from '@/features/analysis/types';
import type { Activity } from '@/features/routes/types';
import { applyShift, shiftFor, type Feedback } from './calibration';

const MAX_STORED = 300;

interface CalibrationState {
  feedback: Feedback[];
  record: (feedback: Feedback) => void;
  remove: (id: string) => void;
  merge: (items: Feedback[]) => number;
  reset: (activity?: Activity) => void;
}

// Retours « plus facile / plus dur » : restent sur l'appareil.
export const useCalibrationStore = create<CalibrationState>()(
  persist(
    (set, get) => ({
      feedback: [],
      record: (feedback) =>
        set((s) => ({ feedback: [...s.feedback.filter((f) => f.id !== feedback.id), feedback].sort((a, b) => b.at - a.at).slice(0, MAX_STORED) })),
      remove: (id) => set((s) => ({ feedback: s.feedback.filter((f) => f.id !== id) })),
      // Fusion d'une sauvegarde : les retours déjà présents sont conservés.
      merge: (items) => {
        const have = new Set(get().feedback.map((f) => f.id));
        const fresh = items.filter((f) => !have.has(f.id));
        if (fresh.length > 0) set((s) => ({ feedback: [...s.feedback, ...fresh].sort((a, b) => b.at - a.at).slice(0, MAX_STORED) }));
        return fresh.length;
      },
      reset: (activity) => set((s) => ({ feedback: activity ? s.feedback.filter((f) => f.activity !== activity) : [] })),
    }),
    { name: storageKey('calibration'), version: 1, partialize: (s) => ({ feedback: s.feedback }) },
  ),
);

// Difficulté ajustée aux retours de l'utilisateur pour ce véhicule (utilisable hors composant).
export const adjustedRating = (rating: Rating, activity: Activity): Rating =>
  applyShift(rating, shiftFor(useCalibrationStore.getState().feedback, activity).shift);
