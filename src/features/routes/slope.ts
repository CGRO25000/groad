// Pente du profil d'altitude : couleur selon le niveau de la montée.

export interface SlopeBand {
  // Pente minimale (%) de la bande ; les descentes et le quasi-plat tombent dans la première.
  from: number;
  color: string;
  label: string;
  // Graduation courte sous l'échelle des pentes.
  short: string;
}

export const SLOPE_BANDS: SlopeBand[] = [
  { from: -Infinity, color: '#94a3b8', label: 'plat ou descente', short: 'plat' },
  { from: 3, color: '#22c55e', label: '3–6 %', short: '3' },
  { from: 6, color: '#eab308', label: '6–10 %', short: '6' },
  { from: 10, color: '#f97316', label: '10–15 %', short: '10' },
  { from: 15, color: '#ef4444', label: '15–20 %', short: '15' },
  { from: 20, color: '#a21caf', label: '> 20 %', short: '20+' },
];

export function slopeBandIndex(percent: number): number {
  let index = 0;
  SLOPE_BANDS.forEach((band, i) => {
    if (percent >= band.from) index = i;
  });
  return index;
}

export const slopeColor = (percent: number): string => SLOPE_BANDS[slopeBandIndex(percent)].color;

// Pente (%) autour de chaque échantillon, mesurée sur ±windowM/2 pour lisser le bruit d'altitude.
export function slopeSeries(dist: number[], ele: number[], windowM = 120): number[] {
  const n = Math.min(dist.length, ele.length);
  const out: number[] = [];
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    while (lo < i && dist[i] - dist[lo] > windowM / 2) lo++;
    if (hi < i) hi = i;
    while (hi < n - 1 && dist[hi + 1] - dist[i] <= windowM / 2) hi++;
    // Au moins un échantillon de chaque côté, même quand ils sont plus espacés que la fenêtre.
    const a = Math.min(lo, Math.max(0, i - 1));
    const b = Math.max(hi, Math.min(n - 1, i + 1));
    const run = dist[b] - dist[a];
    out.push(run > 0 ? ((ele[b] - ele[a]) / run) * 100 : 0);
  }
  return out;
}

export interface SlopeRun {
  // Indices du premier et du dernier échantillon du tronçon (le dernier est le premier du tronçon suivant, sans trou).
  from: number;
  to: number;
  band: number;
}

// Tronçons consécutifs de même bande de pente.
export function slopeRuns(dist: number[], ele: number[], windowM?: number): SlopeRun[] {
  const slopes = slopeSeries(dist, ele, windowM);
  const runs: SlopeRun[] = [];
  for (let i = 0; i < slopes.length - 1; i++) {
    // La pente d'un intervalle est celle de ses deux extrémités.
    const band = slopeBandIndex((slopes[i] + slopes[i + 1]) / 2);
    const last = runs[runs.length - 1];
    if (last && last.band === band) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, band });
  }
  return runs;
}
