import { ACTIVITY_INFO } from '@/features/routes/activities';
import type { Activity } from '@/features/routes/types';
import type { Instruction } from './types';

export type AnnounceBin = 'far' | 'near' | 'now';

// Distances d'annonce : plus courtes pour les déplacements lents.
const BINS: Record<'slow' | 'fast', Record<AnnounceBin, number>> = {
  slow: { far: 150, near: 60, now: 20 },
  fast: { far: 400, near: 150, now: 40 },
};

const isSlow = (activity: Activity) => activity === 'rando' || activity === 'vtt';

// Distance à laquelle on prévient d'un passage difficile ou réglementé.
export const warnDistanceM = (activity: Activity): number => (isSlow(activity) ? 100 : 250);

// Une indication est dépassée quand on a avancé un peu au-delà (tolère le retard du GPS).
export const PASSED_M = 12;

export function nextInstructionIndex(instructions: Instruction[], distanceM: number): number {
  const i = instructions.findIndex((instruction) => instruction.kind !== 'start' && instruction.distanceM > distanceM - PASSED_M);
  return i === -1 ? instructions.length - 1 : i;
}

export function announceBin(distanceM: number, activity: Activity): AnnounceBin | null {
  const bins = BINS[isSlow(activity) ? 'slow' : 'fast'];
  if (distanceM <= bins.now) return 'now';
  if (distanceM <= bins.near) return 'near';
  if (distanceM <= bins.far) return 'far';
  return null;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function spokenText(instruction: Instruction, distanceM: number, bin: AnnounceBin): string {
  if (bin === 'now') return instruction.text;
  const step = bin === 'far' ? 50 : 10;
  const rounded = Math.max(step, Math.round(distanceM / step) * step);
  return `Dans ${rounded} mètres, ${lowerFirst(instruction.text)}`;
}

// Estimation : vitesse récente si on roule, sinon vitesse indicative de l'activité.
export function etaSeconds(remainingM: number, speedMs: number | null, activity: Activity): number {
  const fallback = (ACTIVITY_INFO[activity].speedKmh * 1000) / 3600;
  return remainingM / (speedMs !== null && speedMs >= 1 ? speedMs : fallback);
}

export const ARRIVE_M = 30;
export const OFF_CONFIRM_FIXES = 3;

export function hasArrived(remainingM: number, maxDistanceM: number, totalM: number): boolean {
  return remainingM <= ARRIVE_M && (totalM < 300 || maxDistanceM >= totalM * 0.6);
}
