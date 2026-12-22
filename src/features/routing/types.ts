import type { TraceEvent } from '@/features/analysis/types';
import type { LngLat } from '@/lib/geo';

// Types de voie. road, track et path sont ceux des parcours enregistrés avant l'affinage ; les autres précisent les nouveaux calculs.
export type SurfaceKind = 'road' | 'cobble' | 'gravel' | 'track' | 'rough' | 'path';

// Longueurs en mètres par type de voie : road, track et path sont toujours présents, les autres seulement s'ils ont été relevés.
export type SurfaceSplit = { road: number; track: number; path: number } & Partial<Record<'cobble' | 'gravel' | 'rough', number>>;

// Type de voie à partir d'une distance (m) mesurée depuis le début du tronçon.
export type SurfaceRun = [startM: number, kind: SurfaceKind];

export interface RouterManeuver {
  lngLat: LngLat;
  distanceM: number;
  command: number;
  exit: number;
  angle: number;
}

export interface RoutedLeg {
  coords: LngLat[];
  distanceM: number;
  split: SurfaceSplit;
  surface: SurfaceRun[];
  // Passages notables relevés dans les tags OSM par le moteur (distances du moteur, depuis le début du tronçon).
  events?: TraceEvent[];
  maneuvers?: RouterManeuver[];
}

export type LegEntry = RoutedLeg | 'failed';

// routed: calculé par le moteur · pending: en attente de calcul (ligne droite provisoire)
// failed: aucun chemin trouvé (ligne droite en pointillés)
export type SegmentState = 'routed' | 'pending' | 'failed';

export interface PathSegment {
  key: string;
  from: LngLat;
  to: LngLat;
  coords: LngLat[];
  state: SegmentState;
  split: SurfaceSplit | null;
  surface: SurfaceRun[] | null;
  events: TraceEvent[] | null;
  maneuvers?: RouterManeuver[];
}

export interface PathInfo {
  coords: LngLat[];
  segments: PathSegment[];
  // Change dès qu'un segment change de géométrie ou d'état.
  signature: string;
  pending: number;
  failed: number;
  // Cumul des segments calculés par le moteur.
  split: SurfaceSplit | null;
}

export const EMPTY_PATH: PathInfo = { coords: [], segments: [], signature: '', pending: 0, failed: 0, split: null };
