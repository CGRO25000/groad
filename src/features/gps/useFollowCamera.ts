import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { startFollowController } from './followController';

// Garde la caméra sur la position GPS ; un déplacement manuel de la carte arrête le suivi.
export function useFollowCamera(map: MapLibreMap | null, ready: boolean) {
  useEffect(() => {
    if (!map || !ready) return;
    return startFollowController(map);
  }, [map, ready]);
}
