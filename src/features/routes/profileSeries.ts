import type { LngLat } from '@/lib/geo';
import { densify } from './geometry';
import { smooth } from './stats';

export interface Series {
  // Distance cumulée (m), altitude lissée (m) et coordonnées de chaque échantillon.
  dist: number[];
  ele: number[];
  coords: LngLat[];
}

export interface KnownProfile {
  stepM: number;
  ele: number[];
}

// Échantillons de profil d'un tracé : altitudes lues tous les stepM mètres le long de coords.
export function buildSeries(coords: LngLat[], stepM: number, ele: number[]): Series | null {
  if (ele.length < 3) return null;
  const dense = densify(coords, stepM);
  const smoothed = smooth(ele);
  const n = Math.min(dense.dist.length, smoothed.length);
  if (n < 3) return null;
  return { dist: dense.dist.slice(0, n), ele: smoothed.slice(0, n), coords: dense.coords.slice(0, n) };
}

// Un profil enregistré ne vaut que pour le tracé sur lequel il a été relevé : même longueur, à un pas près.
export function usableProfile(profile: KnownProfile | null | undefined, totalM: number): KnownProfile | null {
  if (!profile || profile.ele.length < 3 || !(profile.stepM > 0)) return null;
  const covered = (profile.ele.length - 1) * profile.stepM;
  return Math.abs(covered - totalM) <= Math.max(profile.stepM, totalM * 0.02) ? profile : null;
}

// Altitude à une distance du départ, interpolée entre deux échantillons.
export function eleAtDistance(dist: number[], ele: number[], distanceM: number): number {
  const last = dist.length - 1;
  if (distanceM <= dist[0]) return ele[0];
  if (distanceM >= dist[last]) return ele[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] <= distanceM) lo = mid;
    else hi = mid;
  }
  const span = dist[hi] - dist[lo];
  return span > 0 ? ele[lo] + ((ele[hi] - ele[lo]) * (distanceM - dist[lo])) / span : ele[lo];
}
