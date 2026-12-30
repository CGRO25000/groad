import { haversineM, type LngLat } from '@/lib/geo';
import type { Avoid } from '@/features/routing/avoid';
import type { Activity } from '@/features/routes/types';
import { buildGraph, LocalRouteError, nearestNode, shortestPath, type LocalRoute, type RawWay } from './localRouter';

// Un point plus loin que cela d'une voie des cartes disponibles n'est pas raccordé.
const MAX_SNAP_M = 400;

// Graphe, raccordement des deux points et plus court chemin : calcul lourd, exécuté hors du fil de l'interface (voir lib/compute).
export function computeLocalRoute(ways: RawWay[], activity: Activity, from: LngLat, to: LngLat, avoid?: Avoid): LocalRoute {
  const graph = buildGraph(ways, activity, avoid);
  const start = nearestNode(graph, from, MAX_SNAP_M);
  const end = nearestNode(graph, to, MAX_SNAP_M);
  if (start === null || end === null) throw new LocalRouteError('Aucune voie praticable près de vous dans les cartes disponibles.');
  const found = shortestPath(graph, start, end);
  if (!found) throw new LocalRouteError('Aucun chemin trouvé entre vous et le parcours dans les cartes disponibles.');

  const straightM = haversineM(from, to);
  if (found.distanceM > Math.max(4000, straightM * 8)) throw new LocalRouteError('Le chemin trouvé fait un trop grand détour : rejoignez le parcours à vue.');
  return { ...found, coords: [...found.coords, to] };
}
