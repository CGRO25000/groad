import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { newId } from '@/features/routes/routesStore';
import { copyOf } from './tripEdit';
import type { Trip } from './types';

const loadDb = () => import('@/db/db');

const byRecent = (a: Trip, b: Trip) => b.updatedAt - a.updatedAt;
let queue: Promise<unknown> = Promise.resolve();

interface TripsState {
  trips: Trip[];
  loaded: boolean;
  load: () => Promise<void>;
  create: (name: string) => Promise<string | null>;
  save: (trip: Trip) => Promise<boolean>;
  // Applique une modification au voyage le plus récent de la base et l'enregistre.
  update: (id: string, change: (trip: Trip) => Trip) => Promise<boolean>;
  duplicate: (id: string) => Promise<string | null>;
  remove: (id: string) => Promise<void>;
}

function fail() {
  useToastStore.getState().push({ id: 'trips-db', kind: 'error', message: "Impossible d'accéder au stockage local de l'application." });
}

export const useTripsStore = create<TripsState>()((set, get) => ({
  trips: [],
  loaded: false,

  load: async () => {
    try {
      const { db } = await loadDb();
      set({ trips: (await db.trips.toArray()).sort(byRecent), loaded: true });
    } catch {
      fail();
    }
  },

  create: async (name) => {
    const now = Date.now();
    const trip: Trip = { id: newId(), name: name.trim() || 'Nouveau voyage', stageIds: [], maxHoursPerDay: 6, createdAt: now, updatedAt: now };
    return (await get().save(trip)) ? trip.id : null;
  },

  save: async (trip) => {
    // L'écran suit tout de suite ; si le stockage refuse, la liste précédente est rétablie.
    const before = get().trips;
    const next = { ...trip, updatedAt: Date.now() };
    set((s) => ({ trips: [next, ...s.trips.filter((t) => t.id !== next.id)].sort(byRecent) }));
    try {
      const { db } = await loadDb();
      await db.trips.put(next);
      return true;
    } catch {
      set({ trips: before });
      fail();
      return false;
    }
  },

  update: (id, change) => {
    // Les modifications se suivent : chacune part du voyage tel que la précédente l'a laissé.
    const run = queue.then(() => {
      const current = get().trips.find((t) => t.id === id);
      return current ? get().save(change(current)) : false;
    });
    queue = run.catch(() => false);
    return run;
  },

  duplicate: async (id) => {
    const source = get().trips.find((t) => t.id === id);
    if (!source) return null;
    const copy = copyOf(source, newId(), Date.now());
    return (await get().save(copy)) ? copy.id : null;
  },

  remove: async (id) => {
    try {
      const { db } = await loadDb();
      await db.trips.delete(id);
      set((s) => ({ trips: s.trips.filter((t) => t.id !== id) }));
    } catch {
      fail();
    }
  },
}));
