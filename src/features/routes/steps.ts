import { pointKey } from '@/features/routing/path';
import type { LngLat } from '@/lib/geo';

// Indices, dans les points du parcours, des étapes : tout ce qui se trouve entre le départ et l'arrivée.
// Sur une boucle, l'arrivée est le départ : tous les points sauf le premier sont des étapes.
export function stepIndexes(count: number, closed: boolean): number[] {
  const end = closed ? count : count - 1;
  return Array.from({ length: Math.max(0, end - 1) }, (_, i) => i + 1);
}

// Noms des étapes, dans l'ordre, tels qu'ils sont mémorisés avec le parcours ; undefined si aucune étape n'est nommée.
export function stepNamesOf(points: LngLat[], closed: boolean, labels: Record<string, string>): (string | null)[] | undefined {
  const names = stepIndexes(points.length, closed).map((i) => labels[pointKey(points[i])]?.trim().slice(0, 80) || null);
  return names.some((n) => n !== null) ? names : undefined;
}

// Libellés (par position) des étapes d'un parcours enregistré, pour l'éditeur.
export function labelsFromSteps(points: LngLat[], closed: boolean, names: (string | null)[] | undefined): Record<string, string> {
  const labels: Record<string, string> = {};
  stepIndexes(points.length, closed).forEach((index, i) => {
    const name = names?.[i];
    if (name) labels[pointKey(points[index])] = name;
  });
  return labels;
}
