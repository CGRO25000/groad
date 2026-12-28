import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect } from 'react';
import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { isCompactLayout } from '@/app/useCompactLayout';
import { useGpsStore } from '@/features/gps/gpsStore';
import { MARK_LAYER, POI_LAYER, POI_RESULTS_LAYER } from '@/features/map/style/layers';
import { useMeasureStore } from '@/features/measure/measureStore';
import { usePoiStore } from '@/features/poi/poiStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import type { LngLat } from '@/lib/geo';
import { useCoordsStore } from './coordsStore';

// Un double toucher zoome la carte : le point n'est retenu que si aucun second toucher ne suit.
const TAP_DELAY_MS = 280;
const TOUCHABLE_LAYERS = [POI_LAYER, POI_RESULTS_LAYER, MARK_LAYER];

// Édition, enregistrement, navigation, recherche d'itinéraire, pose d'un lieu ou mesure : un toucher sur la carte y a déjà un sens.
const busy = (): boolean =>
  busyReason('quick') !== null || useQuickNavStore.getState().active || usePoiStore.getState().placingFor !== null || useMeasureStore.getState().active;

// Toucher la carte choisit un point (repère et fiche « Y aller ») ; les lieux et repères déjà affichés gardent leur propre fiche.
export function usePickPoint(map: MapLibreMap | null, ready: boolean) {
  useEffect(() => {
    if (!map || !ready) return;
    let timer = 0;
    const cancel = () => window.clearTimeout(timer);
    const onClick = (e: MapMouseEvent) => {
      cancel();
      if (busy()) return;
      // Un panneau ouvert couvre le bas de l'écran sur téléphone : un toucher sur la carte ne vise pas un point à atteindre.
      const { panel, panelCollapsed } = useUiStore.getState();
      if (panel && !panelCollapsed && isCompactLayout()) return;
      const layers = TOUCHABLE_LAYERS.filter((id) => map.getLayer(id));
      if (layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0) return;
      const lngLat: LngLat = [e.lngLat.lng, e.lngLat.lat];
      const { y } = e.point;
      timer = window.setTimeout(() => {
        if (busy()) return;
        useCoordsStore.getState().setTarget({ lngLat, label: 'Point choisi' });
        // La fiche s'ouvre en haut de l'écran : un point touché en dessous serait caché derrière elle.
        const height = map.getCanvas().clientHeight;
        if (y < height * 0.4 && useGpsStore.getState().follow === 'off') map.easeTo({ center: lngLat, offset: [0, height * 0.1], duration: 300 });
      }, TAP_DELAY_MS);
    };
    map.on('click', onClick);
    map.on('dblclick', cancel);
    map.on('zoomstart', cancel);
    return () => {
      cancel();
      map.off('click', onClick);
      map.off('dblclick', cancel);
      map.off('zoomstart', cancel);
    };
  }, [map, ready]);
}
