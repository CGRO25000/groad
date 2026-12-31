// Voyage : plusieurs parcours enchaînés, une étape par jour. Tous les champs ajoutés après la première version sont facultatifs.
import type { Activity } from '@/features/routes/types';
import type { PoiKind } from '@/features/poi/poi';
import type { Avoid } from '@/features/routing/avoid';
import type { LngLat } from '@/lib/geo';

export const CURRENCIES = ['CHF', 'EUR', 'USD', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];

// Raccourcis proposés pour la conduite maximale par jour ; toute valeur de 1 à 14 h est acceptée.
export const MAX_HOURS_CHOICES = [3, 4, 6, 8] as const;
export const MAX_HOURS_RANGE = { min: 1, max: 14 } as const;

export const DEFAULT_START_TIME = '08:30';
export const DEFAULT_BREAK_MIN = 60;
export const BREAK_CHOICES = [0, 30, 60, 90, 120] as const;
export const MAX_REST_DAYS = 7;

// Couleurs (assez foncées pour un pictogramme blanc) et pictogrammes proposés pour reconnaître un voyage.
export const TRIP_COLORS = [
  { id: '#be123c', label: 'Rouge' },
  { id: '#c2410c', label: 'Orange' },
  { id: '#a16207', label: 'Ocre' },
  { id: '#15803d', label: 'Vert' },
  { id: '#0f766e', label: 'Turquoise' },
  { id: '#1d4ed8', label: 'Bleu' },
  { id: '#6d28d9', label: 'Violet' },
  { id: '#be185d', label: 'Rose' },
  { id: '#475569', label: 'Ardoise' },
] as const;
export const TRIP_ICONS = ['route', 'mountain', 'tent', 'compass', 'sun', 'camera', 'heart', 'flag', 'tree', 'anchor', 'bike', 'car'] as const;
export type TripIcon = (typeof TRIP_ICONS)[number];

export const LIMITS = {
  name: 80,
  description: 1000,
  note: 1000,
  lodging: 120,
  checklistItems: 100,
  checklistText: 100,
  stages: 100,
  waypoints: 150,
  waypointName: 80,
  waypointNote: 300,
  pauseMin: 480,
  riders: 50,
  breakMin: 480,
} as const;

export interface Lodging {
  name: string;
  address?: string;
  phone?: string;
  // Référence de réservation.
  ref?: string;
  // Proposé par l'itinéraire automatique : un nouveau calcul peut le remplacer.
  auto?: boolean;
}

// Réglages et suivi d'une étape, indexés par identifiant de parcours.
export interface StageInfo {
  note?: string;
  // Heure de départ (HH:MM), à défaut celle du voyage.
  startTime?: string;
  // Heure de départ conseillée par l'itinéraire automatique (coucher du soleil) : un nouveau calcul peut la remplacer.
  autoStart?: boolean;
  lodging?: Lodging;
  lodgingCost?: number;
  otherCost?: number;
  // Jours de repos pris après cette étape.
  restAfter?: number;
  done?: boolean;
  doneAt?: number;
  // Traces enregistrées pendant l'étape (statistiques réelles).
  trackIds?: string[];
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

// Lieu du voyage : le départ, l'arrivée et les sous-étapes (passages, points d'intérêt, pauses, nuits) par lesquelles le trajet passe.
export interface TripWaypoint {
  id: string;
  name: string;
  lngLat: LngLat;
  // Nuit imposée à ce lieu : la journée s'y termine.
  overnight?: boolean;
  // Point d'intérêt : sous-étape par laquelle le trajet passe, de cette catégorie.
  poi?: PoiKind;
  note?: string;
  // Durée de l'arrêt sur place, en minutes.
  pauseMin?: number;
  // Proposé par l'itinéraire automatique : pause, hébergement ou fin de journée sur le tracé. Un nouveau calcul complet le remplace, sauf s'il a été modifié (`kept`).
  auto?: 'stop' | 'stay' | 'cut';
  kept?: boolean;
  // La journée se termine ici, d'après le calcul (à la différence de `overnight`, choisi par l'utilisateur).
  endsDay?: boolean;
}

export interface Trip {
  id: string;
  name: string;
  // Identifiants de parcours, dans l'ordre des étapes.
  stageIds: string[];
  // Date du premier jour (AAAA-MM-JJ), facultative.
  startDate?: string;
  // Durée de conduite maximale visée par jour, en heures.
  maxHoursPerDay: number;
  createdAt: number;
  updatedAt: number;
  description?: string;
  // Couleur (TRIP_COLORS) et pictogramme (TRIP_ICONS) du voyage ; à défaut, ceux de l'application.
  color?: string;
  icon?: TripIcon;
  // Véhicule du garage : sert à la consommation et à l'autonomie.
  vehicleId?: string;
  // Nombre de personnes qui se partagent les frais.
  riders?: number;
  // Heure de départ par défaut (HH:MM).
  startTime?: string;
  // Pauses (repas, photos) par jour, en minutes ; elles allongent l'heure d'arrivée prévue.
  breakMin?: number;
  // Prix du carburant au litre, dans la devise du voyage.
  fuelPrice?: number;
  currency?: Currency;
  checklist?: ChecklistItem[];
  stageInfo?: Record<string, StageInfo>;
  // Lieux saisis dans l'ordre : l'itinéraire, les journées et les pauses en sont déduits (itinéraire automatique).
  waypoints?: TripWaypoint[];
  // Type de véhicule et part de terrain de l'itinéraire automatique (à défaut, ceux du véhicule du voyage).
  activity?: Activity;
  terrain?: number;
  // Péages et autoroutes évités (véhicules à moteur) ; à défaut, le réglage par défaut de l'application.
  avoid?: Avoid;
  // Sans repasser deux fois au même endroit : actif tant que non désactivé (voir noRepeatOf).
  noRepeat?: boolean;
  // Parcours créés par l'itinéraire automatique, un par jour : remplacés à chaque nouveau calcul.
  autoRouteIds?: string[];
  // Empreinte des lieux et réglages du dernier calcul : elle diffère dès que l'un d'eux change.
  autoSig?: string;
  // Empreinte du tracé du dernier calcul (positions des sous-étapes et fins de journée) : elle diffère quand une sous-étape est ajoutée, déplacée ou retirée.
  routeSig?: string;
  // Voyage lancé, puis terminé quand toutes les étapes sont faites.
  startedAt?: number;
  finishedAt?: number;
}

export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const infoOf = (trip: Trip, routeId: string): StageInfo => trip.stageInfo?.[routeId] ?? {};

export const noRepeatOf = (trip: Trip): boolean => trip.noRepeat !== false;

export type TripStatus = 'draft' | 'planned' | 'running' | 'done';

// Brouillon sans étape, prévu, en cours (lancé) ou terminé.
export function statusOf(trip: Trip): TripStatus {
  if (trip.finishedAt !== undefined) return 'done';
  if (trip.startedAt !== undefined) return 'running';
  return trip.stageIds.length === 0 ? 'draft' : 'planned';
}

export const STATUS_LABEL: Record<TripStatus, string> = { draft: 'Brouillon', planned: 'Prévu', running: 'En cours', done: 'Terminé' };

// Suggestions de préparatifs, selon le véhicule des étapes.
export const CHECKLIST_SUGGESTIONS: Record<'common' | 'fuel' | 'bike' | 'foot', string[]> = {
  common: ['Pièce d’identité et permis', 'Assurance et assistance dépannage', 'Chargeur et batterie externe', 'Trousse de premiers secours', 'Cartes hors ligne téléchargées', 'Réservations d’hébergement enregistrées'],
  fuel: ['Pression des pneus et niveaux vérifiés', 'Outils et kit de réparation', 'Bidon de carburant de secours', 'Sangle ou corde de remorquage', 'Lampe frontale'],
  bike: ['Chambre à air et pompe', 'Outil multifonction et maillon rapide', 'Casque et gants', 'Éclairage'],
  foot: ['Eau et en-cas', 'Vêtements de pluie', 'Chaussures adaptées', 'Lampe frontale', 'Couverture de survie'],
};
