import type { LngLat } from '@/lib/geo';
import type { Hourly } from './openMeteo';

export interface Reading {
  tempC: number | null;
  precipMm: number | null;
  precipProb: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  code: number | null;
}

const HOUR_MS = 3_600_000;

// Prévision de l'heure la plus proche de l'instant demandé ; null si l'instant sort de la période couverte.
export function readingAt(h: Hourly, ms: number): Reading | null {
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < h.times.length; i++) {
    const gap = Math.abs(h.times[i] - ms);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  if (best < 0 || bestGap > 1.5 * HOUR_MS) return null;
  return {
    tempC: h.tempC[best],
    precipMm: h.precipMm[best],
    precipProb: h.precipProb[best],
    windKmh: h.windKmh[best],
    gustKmh: h.gustKmh[best],
    code: h.code[best],
  };
}

export interface Sample {
  alongM: number;
  ms: number;
  lngLat: LngLat;
  reading: Reading | null;
}

// Un point de prévision environ tous les 30 km (2 à 8 points) : la météo de montagne change vite, mais chaque point est un envoi.
export function sampleDistances(totalM: number): number[] {
  const count = Math.min(8, Math.max(2, Math.round(totalM / 30_000) + 1));
  return Array.from({ length: count }, (_, i) => (totalM * i) / (count - 1));
}

export type AlertKind = 'rain' | 'wind' | 'cold' | 'heat' | 'storm';

export const THRESHOLDS = {
  rainMm: 0.5,
  rainLikelyProb: 60,
  rainLikelyMm: 0.1,
  windKmh: 40,
  gustKmh: 60,
  coldC: 0,
  heatC: 32,
  stormCode: 95,
} as const;

export interface Alert {
  kind: AlertKind;
  sample: Sample;
}

const n = (v: number | null, fallback: number) => v ?? fallback;

// Le pire passage de chaque type de gêne (pluie, vent, gel, chaleur, orage) le long du parcours.
export function alertsOf(samples: Sample[]): Alert[] {
  const worst = (kind: AlertKind, hit: (r: Reading) => boolean, score: (r: Reading) => number): Alert | null => {
    let best: Sample | null = null;
    for (const s of samples) {
      if (!s.reading || !hit(s.reading)) continue;
      if (best === null || score(s.reading) > score(best.reading!)) best = s;
    }
    return best ? { kind, sample: best } : null;
  };
  return [
    worst('storm', (r) => n(r.code, 0) >= THRESHOLDS.stormCode, (r) => n(r.precipMm, 0) + 100),
    worst(
      'rain',
      (r) => n(r.precipMm, 0) >= THRESHOLDS.rainMm || (n(r.precipProb, 0) >= THRESHOLDS.rainLikelyProb && n(r.precipMm, 0) >= THRESHOLDS.rainLikelyMm),
      (r) => n(r.precipMm, 0),
    ),
    worst('wind', (r) => n(r.gustKmh, 0) >= THRESHOLDS.gustKmh || n(r.windKmh, 0) >= THRESHOLDS.windKmh, (r) => n(r.gustKmh, n(r.windKmh, 0))),
    worst('cold', (r) => r.tempC !== null && r.tempC <= THRESHOLDS.coldC, (r) => -n(r.tempC, 0)),
    worst('heat', (r) => r.tempC !== null && r.tempC >= THRESHOLDS.heatC, (r) => n(r.tempC, 0)),
  ].filter((a): a is Alert => a !== null);
}

// Libellé des codes météo WMO du service.
export function describeCode(code: number | null): string {
  if (code === null) return '—';
  if (code === 0) return 'Dégagé';
  if (code <= 2) return 'Peu nuageux';
  if (code === 3) return 'Couvert';
  if (code === 45 || code === 48) return 'Brouillard';
  if (code >= 51 && code <= 57) return 'Bruine';
  if (code >= 61 && code <= 67) return 'Pluie';
  if (code >= 71 && code <= 77) return 'Neige';
  if (code >= 80 && code <= 82) return 'Averses';
  if (code === 85 || code === 86) return 'Averses de neige';
  if (code >= 95) return 'Orage';
  return 'Variable';
}
