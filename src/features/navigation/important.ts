import { useMemo } from 'react';
import type { Poi } from '@/features/poi/poi';
import { useRoutesStore } from '@/features/routes/routesStore';
import { attentionAhead, type Attention } from './attention';
import { useNavStore } from './navStore';
import { snapToPath } from './path';

// Point d'intérêt du parcours suivi, situé le long du tracé suivi.
export interface LocatedPoi {
  poi: Poi;
  alongM: number;
  offM: number;
}

// Points d'intérêt du parcours suivi qui se trouvent à moins de 2 km du tracé.
export function useRoutePois(): LocatedPoi[] {
  const source = useNavStore((s) => s.source);
  const path = useNavStore((s) => s.path);
  const pois = useRoutesStore((s) => (source?.kind === 'route' ? s.routes.find((r) => r.id === source.id)?.pois : undefined));
  return useMemo(() => {
    if (!path || !pois) return [];
    return pois
      .map((poi) => {
        const found = snapToPath(path, poi.lngLat, null);
        return { poi, alongM: found.distanceM, offM: found.offRouteM };
      })
      .filter((p) => p.offM <= 2000);
  }, [path, pois]);
}

export type Important =
  | { kind: 'attention'; label: string; distanceM: number }
  | { kind: 'poi'; poi: Poi; label: string; distanceM: number };

export const ATTENTION_WITHIN_M = 3000;
export const POI_WITHIN_M = 1500;
const POI_MAX_OFF_M = 300;

// Le point important le plus proche devant soi : passage difficile ou réglementé (3 km), ou point d'intérêt du parcours posé près du tracé (1,5 km).
// À distance égale, le passage à surveiller passe avant.
export function nextImportant(attention: Attention[], pois: LocatedPoi[], distanceM: number): Important | null {
  const candidates: Important[] = [];
  const passage = attentionAhead(attention, distanceM, ATTENTION_WITHIN_M)[0];
  if (passage) candidates.push({ kind: 'attention', label: passage.event.label, distanceM: Math.max(0, passage.distanceM - distanceM) });
  for (const p of pois) {
    const ahead = p.alongM - distanceM;
    if (p.offM <= POI_MAX_OFF_M && ahead >= -20 && ahead <= POI_WITHIN_M) {
      candidates.push({ kind: 'poi', poi: p.poi, label: p.poi.name, distanceM: Math.max(0, ahead) });
    }
  }
  return candidates.sort((a, b) => a.distanceM - b.distanceM || (a.kind === 'attention' ? -1 : 1))[0] ?? null;
}
