import type { SurfaceKind, SurfaceRun } from '@/features/routing/types';
import type { LngLat } from '@/lib/geo';

export type TurnKind = 'sharp-left' | 'left' | 'slight-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn';

// Tracé à suivre, avec la distance cumulée à chaque sommet.
export interface NavPath {
  coords: LngLat[];
  cum: number[];
  totalM: number;
  surface: SurfaceRun[];
  // Étapes intermédiaires (distance le long du tracé).
  stops: number[];
  // Noms des étapes, dans le même ordre que `stops` (un lieu choisi en route).
  stopNames?: (string | null)[];
}

export type InstructionKind = 'start' | 'turn' | 'surface' | 'via' | 'end';

export interface Instruction {
  id: string;
  kind: InstructionKind;
  // Distance depuis le départ, le long du tracé.
  distanceM: number;
  lngLat: LngLat;
  turn?: TurnKind;
  surface?: SurfaceKind;
  text: string;
}

export interface NavProgress {
  // Position projetée sur le tracé, en mètres depuis le départ.
  distanceM: number;
  // Écart entre la position GPS et le tracé.
  offRouteM: number;
  segment: number;
  snapped: LngLat;
  // Cap (degrés) de la position vers le point du tracé le plus proche.
  bearingToRoute: number;
}
