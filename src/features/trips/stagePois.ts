import type { Poi } from '@/features/poi/poi';
import { locatePois, type LocatedPoi } from '@/features/poi/poiPosition';
import type { Route } from '@/features/routes/types';
import { breakMinutesOf, clockFromMinutes, isAutoStop, minutesOfClock } from './autoPlan';

export interface StagePoi extends LocatedPoi {
  // Pause ou nuit proposée par l'itinéraire automatique.
  auto: boolean;
  // Heure de passage estimée (HH:MM), pauses précédentes comprises ; null quand le lieu n'est pas situé sur le tracé.
  at: string | null;
  // Durée prévue de la pause, pour les repères posés par l'itinéraire automatique.
  minutes: number;
}

// Points d'intérêt d'une journée dans l'ordre du trajet, avec leur kilomètre, leur écart au tracé et l'heure de passage estimée.
export function stagePois(route: Route, startTime: string): StagePoi[] {
  const total = Math.max(route.stats.distanceM, 1);
  const startMin = minutesOfClock(startTime);
  let waited = 0;
  return locatePois(route).map((poi) => {
    const minutes = breakMinutesOf(poi.note);
    const placed = Number.isFinite(poi.offM);
    const at = placed ? clockFromMinutes(startMin + ((poi.alongM / total) * route.stats.durationS) / 60 + waited) : null;
    waited += minutes;
    return { ...poi, auto: isAutoStop(poi.id), at, minutes };
  });
}

// Points posés à la main ou trouvés sur la carte : ce que le voyageur veut voir ou faire, hors pauses et nuit proposées.
export const interestPois = (route: Route): Poi[] => (route.pois ?? []).filter((p) => !isAutoStop(p.id));

// « Belvédère (ouvert jusqu'à 18 h), Fromagerie » : tous les points avec leur note, pour un texte à partager.
export const interestText = (pois: readonly Poi[]): string => pois.map((p) => (p.note ? `${p.name} (${p.note})` : p.name)).join(', ');

// « Belvédère, Fromagerie, +2 » : les premiers noms d'une liste de points.
export function namesOf(pois: readonly Poi[], limit = 3): string {
  const shown = pois.slice(0, limit).map((p) => p.name);
  return pois.length > limit ? `${shown.join(', ')}, +${pois.length - limit}` : shown.join(', ');
}
