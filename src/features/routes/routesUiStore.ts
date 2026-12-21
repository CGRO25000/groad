import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import { GROUP_LABEL, NO_FILTER, SORT_LABEL, type GroupKey, type SortKey, type TraceFilter } from './filter';

export type RoutesTab = 'routes' | 'trips' | 'tracks';

interface Prefs {
  sort: SortKey;
  group: GroupKey;
}

interface RoutesUiState {
  tab: RoutesTab;
  // Filtres de chaque liste : ils survivent à la fermeture du panneau, pas au redémarrage ; le tri et le regroupement, eux, sont gardés.
  filters: Record<RoutesTab, TraceFilter>;
  // Voyages repliés dans l'onglet Voyages.
  collapsed: string[];
  setTab: (tab: RoutesTab) => void;
  setFilter: (tab: RoutesTab, filter: TraceFilter) => void;
  toggleTrip: (id: string) => void;
}

const fresh = (): Record<RoutesTab, TraceFilter> => ({ routes: { ...NO_FILTER }, trips: { ...NO_FILTER }, tracks: { ...NO_FILTER } });

export const useRoutesUiStore = create<RoutesUiState>()(
  persist(
    (set) => ({
      tab: 'routes',
      filters: fresh(),
      collapsed: [],
      setTab: (tab) => set({ tab }),
      setFilter: (tab, filter) => set((s) => ({ filters: { ...s.filters, [tab]: filter } })),
      toggleTrip: (id) => set((s) => ({ collapsed: s.collapsed.includes(id) ? s.collapsed.filter((c) => c !== id) : [...s.collapsed, id] })),
    }),
    {
      name: storageKey('routes-ui'),
      version: 1,
      partialize: (s) => ({ prefs: Object.fromEntries(Object.entries(s.filters).map(([tab, f]) => [tab, { sort: f.sort, group: f.group }])) }),
      merge: (stored, current) => {
        const prefs = (stored as { prefs?: Record<string, Partial<Prefs>> } | null)?.prefs ?? {};
        const filters = fresh();
        for (const tab of Object.keys(filters) as RoutesTab[]) {
          const { sort, group } = prefs[tab] ?? {};
          if (sort && sort in SORT_LABEL) filters[tab].sort = sort;
          if (group && group in GROUP_LABEL) filters[tab].group = group;
        }
        return { ...current, filters };
      },
    },
  ),
);
