import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { FINISH_SYMBOL } from '@/features/identity/identity';
import { EMPTY, pointFeature, setData } from '@/features/map/geojson';
import { ensureBadge } from '@/features/map/mapImages';
import { SRC } from '@/features/map/style/sources';
import { useQuickNavStore } from './quickNavStore';

// Drapeau de la destination choisie, et choix de la destination en touchant la carte.
export function useQuickNavMap(map: MapLibreMap | null, ready: boolean) {
  const destination = useQuickNavStore((s) => (s.active ? s.destination : null));
  const picking = useQuickNavStore((s) => s.active && s.picking);

  useEffect(() => {
    if (!map || !ready) return;
    setData(
      map,
      SRC.quickDest,
      destination
        ? {
            type: 'FeatureCollection',
            features: [pointFeature(destination.lngLat, { icon: ensureBadge(map, '#dc2626', FINISH_SYMBOL.id, { path: FINISH_SYMBOL.path }) })],
          }
        : EMPTY,
    );
  }, [map, ready, destination]);

  useEffect(() => {
    if (!map || !ready || !picking) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (e: { lngLat: { lng: number; lat: number } }) =>
      useQuickNavStore.getState().setDestination({ lngLat: [e.lngLat.lng, e.lngLat.lat], label: 'Point sur la carte' });
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      canvas.style.cursor = '';
    };
  }, [map, ready, picking]);
}
