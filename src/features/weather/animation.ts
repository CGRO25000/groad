import type { LngLat } from '@/lib/geo';
import { interpolateAlong } from '@/lib/geo';
import type { Hourly } from './openMeteo';
import { readingAt, type Reading } from './plan';

// Animation de la météo le long d'un trajet : la position avance, la météo prévue à l'heure de passage s'interpole entre les points de prévision.

export interface Along {
  hourly: Hourly[];
  // Distance (m) de chaque point de prévision, croissante.
  distances: number[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const mix = (a: number | null, b: number | null, t: number): number | null => (a === null ? b : b === null ? a : a + (b - a) * t);

// Météo prévue à une distance du départ et à une heure de passage : celle des deux points de prévision voisins, mélangée selon la distance.
export function readingAlong(forecast: Along, alongM: number, ms: number): Reading | null {
  const { hourly, distances } = forecast;
  if (hourly.length === 0) return null;
  let i = 0;
  while (i < distances.length - 2 && alongM > distances[i + 1]) i++;
  const j = Math.min(i + 1, hourly.length - 1);
  const a = readingAt(hourly[i], ms);
  const b = readingAt(hourly[j], ms);
  if (!a || !b) return a ?? b;
  const span = distances[j] - distances[i];
  const t = span > 0 ? clamp((alongM - distances[i]) / span, 0, 1) : 0;
  return {
    tempC: mix(a.tempC, b.tempC, t),
    precipMm: mix(a.precipMm, b.precipMm, t),
    precipProb: mix(a.precipProb, b.precipProb, t),
    windKmh: mix(a.windKmh, b.windKmh, t),
    gustKmh: mix(a.gustKmh, b.gustKmh, t),
    code: t < 0.5 ? a.code : b.code,
  };
}

export type SceneKind = 'none' | 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';

export interface Scene {
  kind: SceneKind;
  // 0 à 1 : de quelques gouttes à l'averse.
  intensity: number;
}

const RAIN_MM = 0.2;

// Ce que l'on voit : le code météo du service, et la pluie mesurée quand le code ne la mentionne pas.
export function sceneOf(reading: Reading | null): Scene {
  if (!reading) return { kind: 'none', intensity: 0 };
  const code = reading.code ?? -1;
  const mm = reading.precipMm ?? 0;
  const wet = clamp(mm / 4, 0.15, 1);
  if (code >= 95) return { kind: 'storm', intensity: Math.max(wet, 0.7) };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', intensity: wet };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || mm >= RAIN_MM) return { kind: 'rain', intensity: wet };
  if (code === 45 || code === 48) return { kind: 'fog', intensity: 0.6 };
  if (code === 3) return { kind: 'cloudy', intensity: 0 };
  if (code === 2) return { kind: 'partly', intensity: 0 };
  if (code === 0 || code === 1) return { kind: 'clear', intensity: 0 };
  return { kind: 'cloudy', intensity: 0 };
}

export const SCENE_COLOR: Record<SceneKind, string> = {
  none: '#cbd5e1',
  clear: '#f59e0b',
  partly: '#fcd34d',
  cloudy: '#94a3b8',
  fog: '#b8c4d0',
  rain: '#3b82f6',
  snow: '#7dd3fc',
  storm: '#7c3aed',
};

export const SCENE_LABEL: Record<SceneKind, string> = {
  none: 'Hors prévision',
  clear: 'Dégagé',
  partly: 'Peu nuageux',
  cloudy: 'Couvert',
  fog: 'Brouillard',
  rain: 'Pluie',
  snow: 'Neige',
  storm: 'Orage',
};

// Dégradé à arrêts nets : une bande de couleur par tranche du trajet, d'après la météo prévue à l'heure de passage.
export function timelineGradient(forecast: Along, totalM: number, depMs: number, durationMs: number, cells = 48): { css: string; kinds: SceneKind[] } {
  const kinds: SceneKind[] = [];
  const stops: string[] = [];
  for (let k = 0; k < cells; k++) {
    const p = (k + 0.5) / cells;
    const kind = sceneOf(readingAlong(forecast, totalM * p, depMs + durationMs * p)).kind;
    kinds.push(kind);
    stops.push(`${SCENE_COLOR[kind]} ${((k / cells) * 100).toFixed(2)}% ${(((k + 1) / cells) * 100).toFixed(2)}%`);
  }
  return { css: `linear-gradient(to right, ${stops.join(', ')})`, kinds };
}

// Point du tracé à une fraction de sa longueur.
export function positionAt(line: LngLat[], cum: number[], progress: number): LngLat {
  const total = cum[cum.length - 1] ?? 0;
  return interpolateAlong(line, cum, total * clamp(progress, 0, 1));
}

// Durée de l'animation d'un bout à l'autre du trajet.
export const PLAY_MS = 16_000;
