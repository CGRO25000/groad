import { ACTIVITIES, type Activity } from './types';

interface ActivityInfo {
  label: string;
  // Vitesse moyenne indicative sur terrain varié.
  speedKmh: number;
  // Montée en m/h ajoutée au temps de parcours (activités musculaires).
  climbMh?: number;
}

export const ACTIVITY_INFO: Record<Activity, ActivityInfo> = {
  '4x4': { label: 'Voiture', speedKmh: 20 },
  moto: { label: 'Moto', speedKmh: 30 },
  quad: { label: 'Quad', speedKmh: 25 },
  vtt: { label: 'Vélo', speedKmh: 14, climbMh: 500 },
  rando: { label: 'Randonnée', speedKmh: 4, climbMh: 600 },
};

// Ancien véhicule (SSV) ramené au plus proche ; toute valeur inconnue devient une voiture.
const LEGACY_ACTIVITY: Record<string, Activity> = { ssv: '4x4' };

export function normalizeActivity(value: unknown): Activity {
  if (typeof value !== 'string') return '4x4';
  return ACTIVITIES.find((a) => a === value) ?? LEGACY_ACTIVITY[value] ?? '4x4';
}
