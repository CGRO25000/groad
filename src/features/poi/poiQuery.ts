import { haversineM, type LngLat } from '@/lib/geo';
import type { PoiKind } from './poi';

// Catégories proposées à la recherche (« autre » n'existe que pour les points posés à la main).
export const SEARCHABLE: PoiKind[] = ['fuel', 'shop', 'food', 'water', 'camp', 'lodging', 'view', 'visit', 'parking'];

export interface Found {
  id: string;
  kind: PoiKind;
  name: string;
  lngLat: LngLat;
}

// Résultats triés du plus proche au plus éloigné d'un point.
export function sortByDistance<T extends { lngLat: LngLat }>(items: T[], from: LngLat): (T & { distanceM: number })[] {
  return items
    .map((item) => ({ ...item, distanceM: haversineM(from, item.lngLat) }))
    .sort((a, b) => a.distanceM - b.distanceM);
}
