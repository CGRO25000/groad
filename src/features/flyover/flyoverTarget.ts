import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { adjustedRating } from '@/features/calibration/calibrationStore';
import type { Mark } from '@/features/marks/marks';
import { buildRoutePath, buildTrackPath } from '@/features/navigation/path';
import type { Track } from '@/features/recording/types';
import type { Route } from '@/features/routes/types';
import type { FlyTarget } from './flyoverController';

// Un parcours planifié : tracé, passages, points d'intérêt et profil enregistrés avec lui, repères posés en roulant ; durationFactor ajuste la durée d'après les traces de l'utilisateur.
export function routeFlyTarget(route: Route, marks: Mark[], durationFactor = 1): FlyTarget {
  const nav = buildRoutePath(route);
  const analysis = analysisOfRoute(route);
  return {
    name: route.name,
    nav,
    events: analysis.events,
    pois: route.pois ?? [],
    marks,
    profile: route.profile,
    rating: adjustedRating(analysis.rating, route.activity),
    activity: route.activity,
    ascentM: route.stats.ascentM,
    descentM: route.stats.descentM,
    distanceM: route.stats.distanceM,
    durationS: route.stats.durationS * durationFactor,
  };
}

// Une trace enregistrée : les passages n'y sont que si elle a été analysée, et il n'y a ni point d'intérêt ni profil enregistré.
export function trackFlyTarget(track: Track, marks: Mark[]): FlyTarget {
  const { stats } = track;
  return {
    name: track.name,
    nav: buildTrackPath(track),
    events: track.analysis?.events ?? [],
    pois: [],
    marks,
    rating: track.analysis?.rating ?? null,
    activity: track.activity,
    ascentM: stats.ascentM,
    descentM: stats.descentM,
    distanceM: stats.distanceM,
    durationS: stats.movingS > 0 ? stats.movingS : stats.durationS,
  };
}
