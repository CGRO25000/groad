import { angleDiffDeg, bearingDeg, haversineM, normalizeDeg } from '@/lib/geo';
import type { Fix } from './gpsStore';

export interface FilterOptions {
  // Au-delà, la position est trop imprécise pour compter dans la distance.
  maxAccuracyM: number;
  // Au-delà, le saut est considéré comme aberrant.
  maxSpeedMs: number;
  // Déplacement minimal pour ignorer la dérive à l'arrêt.
  minMoveM: number;
}

export const DEFAULT_FILTER: FilterOptions = { maxAccuracyM: 50, maxSpeedMs: 70, minMoveM: 3 };

export interface FixDecision {
  accepted: boolean;
  distanceM: number;
  speedMs: number | null;
  bearing: number | null;
}

const isNum = (v: number | null): v is number => v !== null && Number.isFinite(v);

export function evaluateFix(prev: Fix | null, next: Fix, options: FilterOptions = DEFAULT_FILTER): FixDecision {
  const reportedSpeed = isNum(next.speed) && next.speed >= 0 ? next.speed : null;
  const rejected: FixDecision = { accepted: false, distanceM: 0, speedMs: reportedSpeed, bearing: null };

  if (next.accuracy > options.maxAccuracyM) return rejected;
  if (!prev) return { accepted: true, distanceM: 0, speedMs: reportedSpeed, bearing: null };

  const dt = (next.timestamp - prev.timestamp) / 1000;
  if (dt <= 0) return rejected;

  const from: [number, number] = [prev.lng, prev.lat];
  const to: [number, number] = [next.lng, next.lat];
  const distanceM = haversineM(from, to);
  const impliedSpeed = distanceM / dt;
  if (impliedSpeed > options.maxSpeedMs) return rejected;

  // Sous le bruit de mesure : on garde la dernière position de référence.
  const noiseFloor = Math.max(options.minMoveM, Math.min(next.accuracy, 15) * 0.5);
  if (distanceM < noiseFloor) return { ...rejected, speedMs: reportedSpeed ?? 0 };

  return {
    accepted: true,
    distanceM,
    speedMs: reportedSpeed ?? (dt <= 30 ? impliedSpeed : null),
    bearing: distanceM >= 5 ? bearingDeg(from, to) : null,
  };
}

const MIN_HEADING_SPEED_MS = 1;

// Une position rapide (réseau, en cache) ne remplace pas une position déjà obtenue et plus précise.
export const isBetterStart = (current: Fix | null, candidate: Fix): boolean => current === null || candidate.accuracy < current.accuracy;

// Lissage circulaire du cap ; conserve le dernier cap fiable quand le véhicule est à l'arrêt.
export function nextHeading(
  current: number | null,
  fix: Fix,
  decision: FixDecision,
  smoothing = 0.4,
): number | null {
  const speed = decision.speedMs ?? 0;
  if (speed < MIN_HEADING_SPEED_MS) return current;
  const raw = isNum(fix.heading) ? fix.heading : decision.bearing;
  if (raw === null) return current;
  if (current === null) return normalizeDeg(raw);
  return normalizeDeg(current + angleDiffDeg(current, raw) * smoothing);
}
