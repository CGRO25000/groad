import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

// Voyage en cours de route : celui dont on enchaîne les étapes. Mémorisé pour survivre à une fermeture de l'application.
interface TripRunState {
  tripId: string | null;
  begin: (tripId: string) => void;
  end: () => void;
}

export const useTripRunStore = create<TripRunState>()(
  persist(
    (set) => ({
      tripId: null,
      begin: (tripId) => set({ tripId }),
      end: () => set({ tripId: null }),
    }),
    { name: storageKey('tripRun'), version: 1, partialize: (s) => ({ tripId: s.tripId }) },
  ),
);
