import type { SurfaceKind, SurfaceSplit } from './types';

// Ordre d'affichage : du plus roulant au plus difficile.
export const SURFACE_ORDER: readonly SurfaceKind[] = ['road', 'cobble', 'gravel', 'track', 'rough', 'path'];

export const SURFACE_LABEL: Record<SurfaceKind, string> = {
  road: 'Route',
  cobble: 'Pavés',
  gravel: 'Piste empierrée',
  track: 'Piste',
  rough: 'Terrain difficile',
  path: 'Sentier',
};

// Ce que chaque type précise, pour la légende.
export const SURFACE_HINT: Record<SurfaceKind, string> = {
  road: 'asphalte, béton, dalles',
  cobble: 'pavés, pierres taillées',
  gravel: 'gravier, terre compactée',
  track: 'terre, herbe, piste non précisée',
  rough: 'sable, boue, roche, neige, ornières',
  path: 'sentier, chemin muletier, voie piétonne',
};

// Les trois types d'origine : les annonces de guidage et le pointillé du road book n'en distinguent pas davantage.
export type CoarseSurface = 'road' | 'track' | 'path';

export const coarseOf = (kind: SurfaceKind): CoarseSurface =>
  kind === 'road' || kind === 'cobble' ? 'road' : kind === 'path' ? 'path' : 'track';

// Sol non goudronné ou sentier : compte dans la part « terrain » d'un parcours.
export const isTerrain = (kind: SurfaceKind): boolean => kind !== 'road' && kind !== 'cobble';

export const emptySplit = (): SurfaceSplit => ({ road: 0, track: 0, path: 0 });

export function addToSplit(split: SurfaceSplit, kind: SurfaceKind, meters: number): void {
  split[kind] = (split[kind] ?? 0) + meters;
}

// Somme de deux répartitions ; les types absents des deux restent absents.
export function sumSplits(a: SurfaceSplit, b: SurfaceSplit): SurfaceSplit {
  const out = { ...a };
  for (const kind of SURFACE_ORDER) {
    const value = b[kind];
    if (value !== undefined) out[kind] = (out[kind] ?? 0) + value;
  }
  return out;
}

export const splitTotalM = (split: SurfaceSplit | null): number =>
  split ? SURFACE_ORDER.reduce((sum, kind) => sum + (split[kind] ?? 0), 0) : 0;

export const terrainM = (split: SurfaceSplit): number => SURFACE_ORDER.reduce((sum, kind) => sum + (isTerrain(kind) ? (split[kind] ?? 0) : 0), 0);

// Types présents dans une répartition, dans l'ordre d'affichage.
export const kindsIn = (split: SurfaceSplit): SurfaceKind[] => SURFACE_ORDER.filter((kind) => (split[kind] ?? 0) > 0);
