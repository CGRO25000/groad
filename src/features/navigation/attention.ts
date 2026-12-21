import { KIND_INFO, type TraceEvent } from '@/features/analysis/types';
import { PASSED_M } from './guidance';
import { snapToPath } from './path';
import type { NavPath } from './types';

// Passage du parcours, avec sa distance le long du tracé suivi (qui change après un recalcul).
export interface Attention {
  event: TraceEvent;
  distanceM: number;
}

// Un passage plus éloigné du tracé que cela n'est pas sur le chemin suivi (portion abandonnée après un recalcul).
const MAX_OFF_M = 60;

// Passages qui méritent d'être annoncés : difficultés sérieuses, et tout ce qui touche à la réglementation.
export const isNotable = (event: TraceEvent): boolean => KIND_INFO[event.kind].group === 'regulation' || event.level >= 2;

export function attentionFor(events: TraceEvent[], path: NavPath): Attention[] {
  const list: Attention[] = [];
  for (const event of events) {
    if (!isNotable(event)) continue;
    const progress = snapToPath(path, event.lngLat, null);
    if (progress.offRouteM <= MAX_OFF_M) list.push({ event, distanceM: progress.distanceM });
  }
  return list.sort((a, b) => a.distanceM - b.distanceM);
}

// Passages devant soi, dans la limite de withinM.
export function attentionAhead(list: Attention[], distanceM: number, withinM: number): Attention[] {
  return list.filter((a) => a.distanceM >= distanceM - PASSED_M && a.distanceM - distanceM <= withinM);
}
