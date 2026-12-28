import { getSheetHeight } from '@/app/useSheetHeight';
import { useGpsStore } from '@/features/gps/gpsStore';
import { boundsOf } from '@/features/routes/geometry';
import type { LngLat } from '@/lib/geo';
import { useMapStore } from './mapStore';

// Cadre la carte sur des points en laissant libre la zone occupée par le panneau
// (en bas sur mobile ; à gauche pour l'éditeur et à droite pour la bibliothèque sur grand écran).
export function fitPoints(points: LngLat[], panel: 'left' | 'right' = 'right', maxZoom = 16): void {
  const map = useMapStore.getState().map;
  if (!map || points.length === 0) return;
  useGpsStore.getState().setFollow('off');
  // Les marges du suivi persisteraient dans la vue et fausseraient le cadrage.
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });

  const compact = window.innerWidth < 768;
  // Sur téléphone : au-dessus de la feuille réellement affichée (55 % de l'écran à défaut) et à gauche de la colonne de boutons.
  const sheet = getSheetHeight();
  const padding = compact
    ? { top: 90, bottom: sheet > 0 ? sheet + 32 : Math.round(window.innerHeight * 0.55), left: 40, right: 88 }
    : { top: 80, bottom: 80, left: panel === 'left' ? 440 : 80, right: panel === 'right' ? 440 : 80 };

  if (points.length === 1) {
    // Un décalage plutôt qu'un padding : MapLibre garde le padding passé à flyTo, ce qui fausserait les cadrages suivants.
    const offset: [number, number] = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
    map.flyTo({ center: points[0], zoom: Math.max(map.getZoom(), 14), offset, duration: 800 });
    return;
  }
  map.fitBounds(boundsOf(points), { padding, maxZoom, duration: 800 });
}
