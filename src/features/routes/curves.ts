import { angleDiffDeg, bearingDeg, cumulativeM, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';

// Mesure tous les 100 m : le bruit du tracé (quelques mètres) ne compte pas comme un virage.
const STEP_M = 100;
const MIN_STEP_M = 20;
// En dessous, la mesure ne veut rien dire.
const MIN_LENGTH_M = 1000;

export interface Curviness {
  // Cumul des changements de direction, en degrés par kilomètre.
  degPerKm: number;
  label: string;
}

// Une autoroute tourne de quelques degrés par kilomètre, une route de col de plusieurs centaines.
export function curvinessLabel(degPerKm: number): string {
  if (degPerKm < 40) return 'Plutôt droite';
  if (degPerKm < 100) return 'Quelques virages';
  if (degPerKm < 200) return 'Sinueuse';
  return 'Très sinueuse';
}

// Sinuosité d'un tracé ; null quand il est trop court pour la mesurer.
export function curviness(coords: LngLat[]): Curviness | null {
  if (coords.length < 3) return null;
  const cum = cumulativeM(coords);
  const total = cum[cum.length - 1] ?? 0;
  if (total < MIN_LENGTH_M) return null;

  const samples: LngLat[] = [];
  for (let d = 0; d < total; d += STEP_M) samples.push(interpolateAlong(coords, cum, d));
  samples.push(coords[coords.length - 1]);

  let turned = 0;
  let previous: number | null = null;
  for (let i = 1; i < samples.length; i++) {
    if (haversineM(samples[i - 1], samples[i]) < MIN_STEP_M) continue;
    const heading = bearingDeg(samples[i - 1], samples[i]);
    if (previous !== null) turned += Math.abs(angleDiffDeg(previous, heading));
    previous = heading;
  }
  const degPerKm = turned / (total / 1000);
  return { degPerKm, label: curvinessLabel(degPerKm) };
}
