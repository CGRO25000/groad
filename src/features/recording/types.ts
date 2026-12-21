import type { Rating, TraceEvent } from '@/features/analysis/types';
import type { Identity } from '@/features/identity/identity';
import type { Activity } from '@/features/routes/types';
import type { SurfaceSplit } from '@/features/routing/types';

// [longitude, latitude, altitude GPS (m) ou null, horodatage (ms)]
export type TrackPoint = [lng: number, lat: number, ele: number | null, t: number];

export interface TrackStats {
  distanceM: number;
  // Temps écoulé hors pauses.
  durationS: number;
  // Temps passé en déplacement (vitesse > 0,5 m/s).
  movingS: number;
  avgSpeedMs: number | null;
  maxSpeedMs: number;
  ascentM: number | null;
  descentM: number | null;
}

// Analyse d'une trace avec les données OpenStreetMap du voisinage.
export interface TrackAnalysis {
  at: number;
  // Distances mesurées sur la trace, par type de voie ; unknownM = partie sans voie OSM à proximité.
  split: SurfaceSplit;
  unknownM: number;
  // Passages notables (voies dégradées, accès signalés, barrières) et pentes, depuis le départ de la trace.
  events: TraceEvent[];
  rating: Rating;
  // Faux quand les tuiles d'altitude n'ont pas pu être chargées : les pentes ne sont alors pas évaluées.
  slopes: boolean;
}

export interface Track {
  id: string;
  name: string;
  activity: Activity;
  points: TrackPoint[];
  // Indices des points qui commencent un nouveau tronçon : pause, reprise ou perte de signal prolongée.
  breaks: number[];
  stats: TrackStats;
  identity?: Identity;
  // Notes libres de l'utilisateur sur la trace.
  notes?: string;
  // Véhicule du garage avec lequel la trace a été enregistrée (statistiques et entretien).
  vehicleId?: string;
  // Résultat de l'analyse avec les données OpenStreetMap, lancée à la demande.
  analysis?: TrackAnalysis;
  startedAt: number;
  createdAt: number;
  updatedAt: number;
}

// Enregistrement en cours, sauvegardé régulièrement pour survivre à une fermeture inattendue.
export interface RecordingDraft {
  key: 'current';
  updatedAt: number;
  activity: Activity;
  points: TrackPoint[];
  breaks: number[];
  startedAt: number;
  activeMs: number;
  distanceM: number;
}
