import type { Difficulty, Rating, TraceEvent } from '@/features/analysis/types';
import type { Identity } from '@/features/identity/identity';
import type { Poi } from '@/features/poi/poi';
import type { LngLat } from '@/lib/geo';
import type { Avoid } from '@/features/routing/avoid';
import type { RouterManeuver, SurfaceRun, SurfaceSplit } from '@/features/routing/types';

// Voiture (clé historique « 4x4 »), moto, vélo (clé « vtt »), randonnée et quad. Les liens de partage codent l'indice : on ajoute à la fin, jamais au milieu.
export const ACTIVITIES = ['4x4', 'moto', 'vtt', 'rando', 'quad'] as const;
export type Activity = (typeof ACTIVITIES)[number];

// Ordre d'affichage dans les listes de choix : les véhicules à moteur d'abord.
export const ACTIVITY_ORDER: readonly Activity[] = ['4x4', 'moto', 'quad', 'vtt', 'rando'];

export interface RouteStats {
  distanceM: number;
  // null quand les altitudes n'ont pas pu être obtenues.
  ascentM: number | null;
  descentM: number | null;
  minEleM: number | null;
  maxEleM: number | null;
  durationS: number;
}

// Altitudes échantillonnées tous les stepM mètres le long du tracé (voir densify).
export interface RouteProfile {
  stepM: number;
  ele: number[];
}

// Tronçon entre deux points consécutifs ; split est null quand il n'a pas été calculé (ligne droite).
export interface StoredLeg {
  coords: LngLat[];
  split: SurfaceSplit | null;
  surface?: SurfaceRun[];
  // Passages notables relevés par le moteur (distances du moteur, depuis le début du tronçon).
  events?: TraceEvent[];
  maneuvers?: RouterManeuver[];
}

export interface Route {
  id: string;
  name: string;
  activity: Activity;
  // Départ, étapes, arrivée.
  points: LngLat[];
  closed: boolean;
  terrain?: number;
  // Niveau de difficulté voulu à la création.
  difficulty?: Difficulty;
  // Péages et autoroutes évités au calcul (véhicules à moteur) ; absent = aucun évitement.
  avoid?: Avoid;
  // Absent des parcours créés avant l'itinéraire automatique (points reliés en ligne droite).
  legs?: StoredLeg[];
  // Passages notables et note de difficulté, distances depuis le départ du parcours entier.
  events?: TraceEvent[];
  rating?: Rating;
  identity?: Identity;
  // Points d'intérêt posés sur le parcours (lieux à visiter, stations, commerces…).
  pois?: Poi[];
  // Noms des étapes (points entre le départ et l'arrivée), dans l'ordre ; null pour une étape sans nom.
  stepNames?: (string | null)[];
  // Notes libres de l'utilisateur sur le parcours.
  notes?: string;
  // Commentaires ajoutés aux lignes du road book, par clé de ligne (voir RoadbookRow.key).
  rbNotes?: Record<string, string>;
  stats: RouteStats;
  profile: RouteProfile | null;
  createdAt: number;
  updatedAt: number;
}

export interface EditorDraft {
  key: 'editor';
  updatedAt: number;
  routeId: string | null;
  createdAt: number | null;
  name: string;
  activity: Activity;
  points: LngLat[];
  closed: boolean;
  terrain?: number;
  difficulty?: Difficulty;
  avoid?: Avoid;
  labels?: Record<string, string>;
  pendingEnd?: LngLat | null;
  pois?: Poi[];
}
