import { densify } from '@/features/routes/geometry';
import { smooth } from '@/features/routes/stats';
import { routePath } from '@/features/routing/path';
import type { SurfaceSplit } from '@/features/routing/types';
import type { LngLat } from '@/lib/geo';
import type { Activity, Route } from '@/features/routes/types';
import { absoluteEvents, rate, steepEvents } from './events';
import type { Rating, TraceEvent } from './types';

export interface RouteAnalysis {
  events: TraceEvent[];
  rating: Rating;
}

interface Input {
  // Tronçons calculés, avec les passages relevés par le moteur.
  parts: { coords: LngLat[]; split: SurfaceSplit | null; events?: TraceEvent[] | null }[];
  // Tracé complet et altitudes échantillonnées tous les stepM mètres (voir densify) ; null sans profil.
  coords: LngLat[];
  ele: number[] | null;
  stepM: number;
  activity: Activity;
}

// Passages notables d'un parcours planifié : relevés OSM du moteur de calcul et pentes du profil d'altitude.
export function analyzeRoute({ parts, coords, ele, stepM, activity }: Input): RouteAnalysis {
  const events = absoluteEvents(parts);
  if (ele && ele.length >= 3 && stepM > 0) {
    const dense = densify(coords, stepM);
    events.push(...steepEvents(dense.coords, dense.dist, smooth(ele), activity));
  }
  events.sort((a, b) => a.distanceM - b.distanceM);
  return { events, rating: rate(events) };
}

// Analyse enregistrée avec le parcours ; à défaut (parcours créé avant le relevé des passages), pentes déduites du profil d'altitude.
export function analysisOfRoute(route: Route): RouteAnalysis {
  if (route.events && route.rating) return { events: route.events, rating: route.rating };
  return analyzeRoute({
    parts: route.legs ?? [],
    coords: routePath(route),
    ele: route.profile?.ele ?? null,
    stepM: route.profile?.stepM ?? 0,
    activity: route.activity,
  });
}
