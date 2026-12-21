import { haversineM, type LngLat } from '@/lib/geo';

// [longitude, latitude, horodatage (ms)]
export type Crumb = [lng: number, lat: number, t: number];

// Une position n'est gardée que si elle est assez précise et assez loin de la précédente.
export const CRUMB_MIN_STEP_M = 15;
export const CRUMB_MAX_ACCURACY_M = 60;
export const CRUMB_MAX_COUNT = 2400;
// Après cette pause sans position, une nouvelle sortie commence : l'ancien fil n'a plus de sens.
export const CRUMB_STALE_MS = 12 * 3_600_000;
// En dessous de cette distance, un retour n'a pas d'intérêt.
export const MIN_RETURN_M = 150;

export interface CrumbFix {
  lng: number;
  lat: number;
  accuracy: number;
  timestamp: number;
}

// Ramène le fil à CRUMB_MAX_COUNT en éclaircissant sa première moitié (le départ reste, le récent garde son détail).
export function thin(trail: Crumb[], max = CRUMB_MAX_COUNT): Crumb[] {
  if (trail.length <= max) return trail;
  const half = Math.floor(trail.length / 2);
  const older = trail.slice(0, half).filter((_, i) => i % 2 === 0 || i === half - 1);
  return [...older, ...trail.slice(half)];
}

// Nouveau fil après une position, ou null si elle n'est pas retenue.
export function appendCrumb(trail: Crumb[], fix: CrumbFix): Crumb[] | null {
  if (fix.accuracy > CRUMB_MAX_ACCURACY_M) return null;
  const crumb: Crumb = [fix.lng, fix.lat, fix.timestamp];
  const last = trail[trail.length - 1];
  if (!last || fix.timestamp - last[2] > CRUMB_STALE_MS) return [crumb];
  if (haversineM([last[0], last[1]], [fix.lng, fix.lat]) < CRUMB_MIN_STEP_M) return null;
  return thin([...trail, crumb]);
}

export function trailLengthM(trail: Crumb[]): number {
  let total = 0;
  for (let i = 1; i < trail.length; i++) total += haversineM([trail[i - 1][0], trail[i - 1][1]], [trail[i][0], trail[i][1]]);
  return total;
}

export const trailPoints = (trail: Crumb[]): LngLat[] => trail.map(([lng, lat]) => [lng, lat]);
