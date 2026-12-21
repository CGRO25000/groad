import { create } from 'zustand';
import type { TraceEvent } from './types';

// Passages affichés sur la carte : ceux du parcours en cours d'édition ou de la fiche ouverte.
interface EventsState {
  events: TraceEvent[];
  selected: number | null;
  setEvents: (events: TraceEvent[]) => void;
  select: (index: number | null) => void;
}

export const useEventsStore = create<EventsState>()((set) => ({
  events: [],
  selected: null,
  setEvents: (events) => set({ events, selected: null }),
  select: (selected) => set({ selected }),
}));
