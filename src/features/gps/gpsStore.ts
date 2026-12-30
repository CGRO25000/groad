import { create } from 'zustand';

export interface Fix {
  lng: number;
  lat: number;
  accuracy: number;
  altitude: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

// off: GPS éteint · searching: pas encore de position · active: positions reçues
// lost: plus de position récente · denied: permission refusée · unavailable: API absente ou contexte non sécurisé
export type GpsStatus = 'off' | 'searching' | 'active' | 'lost' | 'denied' | 'unavailable';

// Cause d'un refus (application Android) : Groad n'est pas autorisé, ou la localisation de l'appareil est éteinte.
export type GpsIssue = 'permission' | 'services';

// follow: caméra centrée sur la position (nord en haut) · heading: caméra centrée et orientée dans le sens du déplacement
export type FollowMode = 'off' | 'follow' | 'heading';

interface GpsState {
  status: GpsStatus;
  issue: GpsIssue | null;
  fix: Fix | null;
  speed: number | null;
  heading: number | null;
  tripDistance: number;
  tripStartedAt: number | null;
  follow: FollowMode;
  setFollow: (follow: FollowMode) => void;
}

export const INITIAL_GPS: Omit<GpsState, 'setFollow'> = {
  status: 'off',
  issue: null,
  fix: null,
  speed: null,
  heading: null,
  tripDistance: 0,
  tripStartedAt: null,
  follow: 'off',
};

export const useGpsStore = create<GpsState>()((set) => ({
  ...INITIAL_GPS,
  setFollow: (follow) => set({ follow }),
}));
