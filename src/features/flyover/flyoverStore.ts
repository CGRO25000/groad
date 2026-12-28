import { create } from 'zustand';
import type { Rating } from '@/features/analysis/types';
import type { Series } from '@/features/routes/profileSeries';
import type { Activity } from '@/features/routes/types';
import { DEFAULT_FLY_SPEED, type FlySpeed } from './flyoverMath';
import type { Hud, Stop } from './flyoverStops';

// loading : en cours · ready : disponible · unavailable : hors ligne ou service injoignable
export type DataStatus = 'loading' | 'ready' | 'unavailable';

// Ce qu'il faut savoir du trajet avant de partir.
export interface FlySummary {
  distanceM: number;
  durationS: number | null;
  ascentM: number | null;
  descentM: number | null;
  rating: Rating | null;
  activity: Activity | null;
  // Plus long tronçon sans station-service notée (m) ; null sans station.
  fuelGapM: number | null;
}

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
  // Jalons du trajet (localités, directions, passages, points d'intérêt) et ce que l'on voit à la position courante.
  stops: Stop[];
  hud: Hud | null;
  // Profil d'altitude du trajet, pour le graphique.
  series: Series | null;
  places: DataStatus;
  elevation: DataStatus;
  summary: FlySummary | null;
  // Le tracé est coloré selon la pente.
  slopeLine: boolean;
  begin: (init: { name: string; totalM: number; speed: FlySpeed; durationS: number; summary: FlySummary }) => void;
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
  stops: [],
  hud: null,
  series: null,
  places: 'loading',
  elevation: 'loading',
  summary: null,
  slopeLine: true,
  begin: (init) => set({ ...init, active: true, playing: false, progress: 0, stops: [], hud: null, series: null, places: 'loading', elevation: 'loading' }),
  end: () => set({ active: false, playing: false, progress: 0, stops: [], hud: null, series: null, summary: null }),
}));
