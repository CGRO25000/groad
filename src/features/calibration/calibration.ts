import { RATING_ORDER, type Rating } from '@/features/analysis/types';
import type { Track } from '@/features/recording/types';
import { estimateDurationS } from '@/features/routes/stats';
import type { Activity } from '@/features/routes/types';

// Retour de l'utilisateur après une sortie : l'estimation affichée était trop sévère (-1), juste (0) ou trop indulgente (1).
export interface Feedback {
  // Parcours ou trace concerné ; un seul retour par élément.
  id: string;
  activity: Activity;
  at: number;
  delta: -1 | 0 | 1;
  // Décalage de difficulté déjà appliqué à l'estimation que l'utilisateur avait sous les yeux.
  shift: number;
}

// Pas de réglage en dessous de 3 retours : un seul avis ne dit rien d'un véhicule.
export const MIN_FEEDBACK = 3;
const RECENT_FEEDBACK = 12;
const MAX_SHIFT = 2;
// Écart de durée en dessous duquel on ne corrige pas (bruit).
const FACTOR_DEADBAND = 0.08;
const MIN_FACTOR = 0.5;
const MAX_FACTOR = 1.8;
const MIN_TRACK_M = 3000;
const MIN_TRACK_MOVING_S = 600;

export interface Shift {
  shift: number;
  count: number;
}

// Décalage d'un véhicule : moyenne des écarts ressentis par rapport à l'estimation brute, arrondie au niveau le plus proche.
export function shiftFor(feedback: Feedback[], activity: Activity): Shift {
  const recent = feedback
    .filter((f) => f.activity === activity)
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_FEEDBACK);
  if (recent.length < MIN_FEEDBACK) return { shift: 0, count: recent.length };
  const mean = recent.reduce((sum, f) => sum + f.delta + f.shift, 0) / recent.length;
  const shift = Math.sign(mean) * Math.min(MAX_SHIFT, Math.round(Math.abs(mean)));
  return { shift: shift === 0 ? 0 : shift, count: recent.length };
}

export function applyShift(rating: Rating, shift: number): Rating {
  const index = Math.min(RATING_ORDER.length - 1, Math.max(0, RATING_ORDER.indexOf(rating) + shift));
  return RATING_ORDER[index];
}

export interface DurationSample {
  predictedS: number;
  actualS: number;
}

// Traces enregistrées servant à comparer l'estimation de durée au temps réellement passé en mouvement.
export function durationSamples(tracks: Track[], activity: Activity): DurationSample[] {
  return tracks
    .filter((t) => t.activity === activity && t.stats.distanceM >= MIN_TRACK_M && t.stats.movingS >= MIN_TRACK_MOVING_S)
    .map((t) => ({ predictedS: estimateDurationS(activity, t.stats.distanceM, t.stats.ascentM), actualS: t.stats.movingS }));
}

export interface DurationFactor {
  factor: number;
  count: number;
}

// Rapport médian entre le temps réel et le temps estimé, d'après vos propres traces.
export function durationFactor(samples: DurationSample[]): DurationFactor {
  if (samples.length < MIN_FEEDBACK) return { factor: 1, count: samples.length };
  const ratios = samples.map((s) => s.actualS / s.predictedS).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 === 1 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  if (!Number.isFinite(median) || Math.abs(median - 1) < FACTOR_DEADBAND) return { factor: 1, count: samples.length };
  return { factor: Math.round(Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, median)) * 100) / 100, count: samples.length };
}
