import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { useFlyoverStore } from '@/features/flyover/flyoverStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { SRC } from './style/sources';
import { useView3dStore } from './view3dStore';

const TERRAIN_EXAGGERATION = 1.4;

// Vue 3D : relief réel (tuiles d'altitude), inclinaison de la caméra et geste d'inclinaison à deux doigts.
export function useView3d(map: MapLibreMap | null, ready: boolean) {
  const on = useView3dStore((s) => s.on);
  const pitch = useView3dStore((s) => s.pitch);

  useEffect(() => {
    if (!map || !ready) return;
    const onPitchEnd = (e: { originalEvent?: unknown }) => {
      const store = useView3dStore.getState();
      if (e.originalEvent && store.on) store.setPitch(map.getPitch());
    };
    map.on('pitchend', onPitchEnd);
    return () => {
      map.off('pitchend', onPitchEnd);
    };
  }, [map, ready]);

  useEffect(() => {
    if (!map || !ready) return;
    if (on) {
      map.setTerrain({ source: SRC.terrain, exaggeration: TERRAIN_EXAGGERATION });
      map.touchPitch.enable();
    } else {
      map.touchPitch.disable();
      map.setTerrain(null);
    }
  }, [map, ready, on]);

  // Avec le suivi GPS (useFollowCamera) ou le survol, la caméra est pilotée image par image.
  useEffect(() => {
    if (!map || !ready || useGpsStore.getState().follow !== 'off' || useFlyoverStore.getState().active) return;
    const target = on ? pitch : 0;
    if (Math.abs(map.getPitch() - target) > 0.5) map.easeTo({ pitch: target, duration: 600 });
  }, [map, ready, on, pitch]);
}
