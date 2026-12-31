import type { Difficulty } from '@/features/analysis/types';
import type { Activity } from '@/features/routes/types';
import { avoidKey, type Avoid } from './avoid';
import { motorProfile, type MotorKind } from './brouterProfile';

export type ProfileSpec =
  | { key: string; builtin: string }
  | { key: string; custom: { kind: MotorKind; terrain: number; text: string } };

// Le curseur « terrain » est en pourcentage, par pas de 10.
export const TERRAIN_STEP = 10;
export const DEFAULT_TERRAIN = 70;

export function snapTerrain(percent: number): number {
  return Math.min(100, Math.max(0, Math.round(percent / TERRAIN_STEP) * TERRAIN_STEP));
}

// Profils BRouter prédéfinis du plus routier au plus tout-terrain.
const BIKE_PROFILES = ['fastbike', 'trekking', 'gravel', 'mtb'] as const;

const motorKind = (activity: Activity): MotorKind => (activity === 'moto' ? 'moto' : activity === 'quad' ? 'quad' : 'car');

const bikeProfile = (terrain: number) => BIKE_PROFILES[Math.min(BIKE_PROFILES.length - 1, Math.floor(terrain / 25))];

// Les virages ne concernent que la moto : pour les autres véhicules, l'option est sans effet sur le calcul comme sur la clé.
const effectiveAvoid = (activity: Activity, avoid?: Avoid): Avoid | undefined => (avoid?.curvy && activity !== 'moto' ? { ...avoid, curvy: undefined } : avoid);

// Identifie le profil réellement utilisé : deux réglages donnant le même profil partagent leurs itinéraires calculés.
export function profileKey(activity: Activity, terrainPercent: number, difficulty: Difficulty = 'medium', avoid?: Avoid): string {
  const terrain = snapTerrain(terrainPercent);
  if (activity === 'rando') return 'b:hiking-mountain';
  if (activity === 'vtt') return `b:${bikeProfile(terrain)}`;
  // Le niveau « moyen » garde la clé historique ; seuls les véhicules à moteur ont un profil qui en dépend, comme pour les péages et autoroutes évités.
  return `m:${motorKind(activity)}:${terrain}${difficulty === 'medium' ? '' : `:${difficulty}`}${avoidKey(effectiveAvoid(activity, avoid))}`;
}

export function profileSpec(activity: Activity, terrainPercent: number, difficulty: Difficulty = 'medium', avoid?: Avoid): ProfileSpec {
  const terrain = snapTerrain(terrainPercent);
  const key = profileKey(activity, terrain, difficulty, avoid);
  if (activity === 'rando') return { key, builtin: 'hiking-mountain' };
  if (activity === 'vtt') return { key, builtin: bikeProfile(terrain) };
  const kind = motorKind(activity);
  return { key, custom: { kind, terrain, text: motorProfile(kind, terrain, difficulty, effectiveAvoid(activity, avoid)) } };
}

// La randonnée n'a qu'un profil : le curseur n'aurait aucun effet.
export const supportsTerrain = (activity: Activity): boolean => activity !== 'rando';

export const isMotorized = (activity: Activity): boolean => activity !== 'vtt' && activity !== 'rando';
