import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { Activity, Route } from '@/features/routes/types';
import type { Avoid } from '@/features/routing/avoid';
import type { LngLat } from '@/lib/geo';

export interface Destination {
  lngLat: LngLat;
  label: string;
}

// idle : rien à calculer · locating : attente de la position · computing : itinéraire en cours · ready · error
export type QuickStatus = 'idle' | 'locating' | 'computing' | 'ready' | 'error';

export const QUICK_TERRAINS = [
  { label: 'Route', terrain: 0 },
  { label: 'Mixte', terrain: 50 },
  { label: 'Terrain', terrain: 90 },
] as const;

const MAX_RECENTS = 5;

interface QuickNavState {
  active: boolean;
  destination: Destination | null;
  activity: Activity;
  terrain: number;
  // Péages et autoroutes évités (véhicules à moteur).
  avoid: Avoid;
  status: QuickStatus;
  route: Route | null;
  error: string | null;
  // La destination se choisit en touchant la carte.
  picking: boolean;
  recents: Destination[];

  open: (activity: Activity, avoid?: Avoid) => void;
  close: () => void;
  setDestination: (destination: Destination | null) => void;
  setActivity: (activity: Activity) => void;
  setTerrain: (terrain: number) => void;
  setAvoid: (avoid: Avoid) => void;
  setPicking: (picking: boolean) => void;
  patch: (patch: Partial<Pick<QuickNavState, 'status' | 'route' | 'error'>>) => void;
  pushRecent: (destination: Destination) => void;
}

const sameSpot = (a: LngLat, b: LngLat) => Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4;

export const useQuickNavStore = create<QuickNavState>()(
  persist(
    (set) => ({
      active: false,
      destination: null,
      activity: '4x4',
      terrain: 0,
      avoid: {},
      status: 'idle',
      route: null,
      error: null,
      picking: false,
      recents: [],

      open: (activity, avoid = {}) => set({ active: true, destination: null, activity, avoid, status: 'idle', route: null, error: null, picking: false }),
      close: () => set({ active: false, destination: null, status: 'idle', route: null, error: null, picking: false }),
      setDestination: (destination) => set({ destination, picking: false, status: 'idle', route: null, error: null }),
      setActivity: (activity) => set({ activity }),
      setTerrain: (terrain) => set({ terrain }),
      setAvoid: (avoid) => set({ avoid }),
      setPicking: (picking) => set({ picking }),
      patch: (patch) => set(patch),
      pushRecent: (destination) =>
        set((s) => ({ recents: [destination, ...s.recents.filter((r) => !sameSpot(r.lngLat, destination.lngLat))].slice(0, MAX_RECENTS) })),
    }),
    { name: storageKey('recents'), version: 1, partialize: (s) => ({ recents: s.recents }) },
  ),
);
