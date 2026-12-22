import { analyzeRoute } from '@/features/analysis/routeAnalysis';
import { computeStats } from '@/features/routes/stats';
import type { Activity, Route } from '@/features/routes/types';
import type { RoutedLeg } from '@/features/routing/types';
import { haversineM, type LngLat } from '@/lib/geo';

// Identifiant du parcours éphémère de « Naviguer » : il n'est enregistré que sur demande.
export const QUICK_ID = 'quick';

interface Input {
  from: LngLat;
  to: LngLat;
  label: string;
  activity: Activity;
  terrain: number;
  leg: RoutedLeg;
  now: number;
}

// Le moteur accroche le tracé à la voie la plus proche : on relie la position et la destination au tracé.
function connect(from: LngLat, coords: LngLat[], to: LngLat): LngLat[] {
  const out = coords.slice();
  if (haversineM(from, out[0]) > 0.5) out.unshift(from);
  if (haversineM(to, out[out.length - 1]) > 0.5) out.push(to);
  return out;
}

export const shortName = (label: string): string => label.split(',')[0].trim() || label;

// Parcours d'un seul tronçon, de la position actuelle à la destination.
export function buildQuickRoute({ from, to, label, activity, terrain, leg, now }: Input): Route {
  const coords = connect(from, leg.coords, to);
  const prefixM = haversineM(from, leg.coords[0]);
  const analysis = analyzeRoute({ parts: [leg], coords, ele: null, stepM: 0, activity });
  return {
    id: QUICK_ID,
    name: `Vers ${shortName(label)}`,
    activity,
    points: [from, to],
    closed: false,
    terrain,
    difficulty: 'medium',
    legs: [{ coords, split: leg.split, surface: leg.surface, events: leg.events, maneuvers: leg.maneuvers?.map((maneuver) => ({ ...maneuver, distanceM: maneuver.distanceM + (prefixM > 0.5 ? prefixM : 0) })) }],
    events: analysis.events,
    rating: analysis.rating,
    stats: computeStats(coords, activity, null),
    profile: null,
    createdAt: now,
    updatedAt: now,
  };
}
