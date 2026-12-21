import type { Route } from '@/features/routes/types';
import { cumulativeM, interpolateAlong, type LngLat } from '@/lib/geo';
import { routePath } from './path';
import type { SurfaceKind, SurfaceRun } from './types';
import { splitTotalM } from './surfaces';

export { splitTotalM };

// Portion continue d'un tracé sur un même type de voie ; null quand il est inconnu.
export interface SurfacePiece {
  coords: LngLat[];
  kind: SurfaceKind | null;
}

function slice(coords: LngLat[], cum: number[], from: number, to: number): LngLat[] {
  let lo = 0;
  let hi = cum.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= from) lo = mid + 1;
    else hi = mid;
  }
  const out: LngLat[] = [interpolateAlong(coords, cum, from)];
  for (let i = lo; i < cum.length && cum[i] < to; i++) out.push(coords[i]);
  out.push(interpolateAlong(coords, cum, to));
  return out;
}

// Découpe une ligne selon ses types de voie. Les distances des séquences sont celles du moteur de calcul ;
// rawLengthM (leur longueur totale) permet de les ramener à la longueur réelle de la ligne.
export function splitBySurface(coords: LngLat[], runs: SurfaceRun[], rawLengthM = 0): SurfacePiece[] {
  if (coords.length < 2) return [];
  if (runs.length === 0) return [{ coords, kind: null }];

  const cum = cumulativeM(coords);
  const total = cum[cum.length - 1];
  const scale = rawLengthM > 0 && total > 0 ? total / rawLengthM : 1;
  const pieces: SurfacePiece[] = [];

  runs.forEach(([start, kind], i) => {
    const from = i === 0 ? 0 : Math.min(total, start * scale);
    const to = i + 1 < runs.length ? Math.min(total, runs[i + 1][0] * scale) : total;
    if (to - from < 0.5) return;
    const part = slice(coords, cum, from, to);
    const last = pieces[pieces.length - 1];
    if (last && last.kind === kind) for (let k = 1; k < part.length; k++) last.coords.push(part[k]);
    else pieces.push({ coords: part, kind });
  });
  return pieces.length > 0 ? pieces : [{ coords, kind: null }];
}

// Portions colorables d'un parcours enregistré (un ancien parcours sans détail de voie donne une seule portion).
export function routePieces(route: Route): SurfacePiece[] {
  if (!route.legs || route.legs.length === 0) return [{ coords: routePath(route), kind: null }];
  return route.legs.flatMap((leg) => splitBySurface(leg.coords, leg.surface ?? [], splitTotalM(leg.split)));
}
