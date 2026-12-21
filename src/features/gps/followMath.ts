import { angleDiffDeg, destinationPoint, normalizeDeg, type LngLat } from '@/lib/geo';

// Part du chemin parcourue vers la cible sur un pas de temps dt, pour un lissage exponentiel de constante tau.
export const smoothFactor = (dtS: number, tauS: number): number => 1 - Math.exp(-Math.max(0, dtS) / tauS);

export const smoothValue = (current: number, target: number, dtS: number, tauS: number): number =>
  current + (target - current) * smoothFactor(dtS, tauS);

export const smoothAngle = (current: number, target: number, dtS: number, tauS: number): number =>
  normalizeDeg(current + angleDiffDeg(current, target) * smoothFactor(dtS, tauS));

// Valable sur les quelques mètres d'un pas d'animation.
export function smoothPoint(current: LngLat, target: LngLat, dtS: number, tauS: number): LngLat {
  const k = smoothFactor(dtS, tauS);
  return [current[0] + (target[0] - current[0]) * k, current[1] + (target[1] - current[1]) * k];
}

// Position estimée dtS secondes après la dernière mesure, en poursuivant tout droit à la même vitesse.
export function deadReckon(from: LngLat, headingDeg: number, speedMs: number, dtS: number): LngLat {
  const distanceM = speedMs * dtS;
  return distanceM < 0.05 ? from : destinationPoint(from, headingDeg, distanceM);
}

// Zoom conseillé selon la vitesse : de près à l'arrêt ou au pas, de plus en plus large à mesure que l'on accélère.
const ZOOM_BY_KMH: [kmh: number, zoom: number][] = [
  [0, 17.5],
  [10, 17.5],
  [30, 17],
  [50, 16.3],
  [80, 15.6],
  [110, 14.9],
];

export function autoZoom(speedMs: number | null): number {
  const kmh = Math.max(0, (speedMs ?? 0) * 3.6);
  for (let i = 1; i < ZOOM_BY_KMH.length; i++) {
    const [k1, z1] = ZOOM_BY_KMH[i];
    if (kmh <= k1) {
      const [k0, z0] = ZOOM_BY_KMH[i - 1];
      return z0 + ((z1 - z0) * (kmh - k0)) / (k1 - k0);
    }
  }
  return ZOOM_BY_KMH[ZOOM_BY_KMH.length - 1][1];
}

// Marges de la carte pour que le centre de la caméra tombe à la hauteur `rest` (0 à 1) de la zone visible au-dessus d'une feuille.
export function restPadding(canvasH: number, sheetH: number, rest: number): { top: number; bottom: number } {
  const visibleH = Math.max(0, canvasH - sheetH);
  const y = rest * visibleH;
  const top = 2 * y - canvasH + sheetH;
  return top >= 0 ? { top, bottom: sheetH } : { top: 0, bottom: sheetH - top };
}
