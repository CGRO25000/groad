import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { AttributionControl, Map as MapLibreMap, ScaleControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useEventsMap } from '@/features/analysis/useEventsMap';
import { useTraceMarkers } from '@/features/display/useTraceMarkers';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { ensureVehicleImage } from '@/features/garage/vehicleImages';
import { positionFeatures } from '@/features/gps/positionFeatures';
import { useMarksMap } from '@/features/marks/useMarksMap';
import { useToolsMap } from '@/features/measure/useToolsMap';
import { usePickPoint } from '@/features/coords/usePickPoint';
import { useTripMap } from '@/features/trips/useTripMap';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useGroupMap } from '@/features/live/group/useGroupMap';
import { useBatterySaver } from '@/features/power/power';
import { useFollowCamera } from '@/features/gps/useFollowCamera';
import { useNavMap } from '@/features/navigation/useNavMap';
import { useNavStore } from '@/features/navigation/navStore';
import { usePoiMap } from '@/features/poi/usePoiMap';
import { useQuickNavMap } from '@/features/quicknav/useQuickNavMap';
import { useTrackMap } from '@/features/recording/useTrackMap';
import { useRouteMap } from '@/features/routes/useRouteMap';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { displayTheme, useDisplayTheme } from '@/features/settings/displayTheme';
import { useFlyoverStore } from '@/features/flyover/flyoverStore';
import { useLayersStore } from './layersStore';
import { registerMapImages } from './mapImages';
import { useMapStore } from './mapStore';
import { applyMapState, buildStyle } from './style/buildStyle';
import { getContourTilesUrl } from './style/contours';
import { SRC } from './style/sources';
import { useView3d } from './useView3d';
import { MAX_PITCH, useView3dStore } from './view3dStore';
import { useViewStore } from './viewStore';

// MapLibre 6 résout son worker relativement à son propre module : on lui donne l'URL émise par Vite.
setWorkerUrl(workerUrl);

export default function MapScreen() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const theme = useDisplayTheme();
  const base = useLayersStore((s) => s.base);
  const overlays = useLayersStore((s) => s.overlays);
  const restrictedMode = useLayersStore((s) => s.restrictedMode);
  const view3d = useView3dStore((s) => s.on);
  const dimSetting = useSettingsStore((s) => s.navDimMap);
  const navigating = useNavStore((s) => s.status === 'running');
  const dim = dimSetting && navigating;
  const fix = useGpsStore((s) => s.fix);
  const heading = useGpsStore((s) => s.heading);
  const follow = useGpsStore((s) => s.follow);
  const flying = useFlyoverStore((s) => s.active);
  const vehicle = useGarageStore(activeVehicle);
  const setSharedMap = useMapStore((s) => s.setMap);
  const saver = useBatterySaver();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let instance: MapLibreMap;
    try {
      const view = useViewStore.getState();
      instance = new MapLibreMap({
        container,
        style: buildStyle(
          {
            theme: displayTheme(),
            base: useLayersStore.getState().base,
            overlays: useLayersStore.getState().overlays,
            restrictedMode: useLayersStore.getState().restrictedMode,
            view3d: useView3dStore.getState().on,
          },
          getContourTilesUrl(),
        ),
        center: view.center,
        zoom: view.zoom,
        bearing: view.bearing,
        minZoom: 2,
        maxZoom: 20,
        maxPitch: MAX_PITCH,
        pitchWithRotate: false,
        attributionControl: false,
        fadeDuration: 100,
        // Au-delà de 2, la finesse gagnée ne se voit presque pas mais le dessin coûte bien plus cher (téléphones à écran 3×).
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }

    instance.addControl(new AttributionControl({ compact: true }), 'bottom-left');
    instance.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    // MapLibre déplie les crédits à chaque changement de sources ; repliés, ils restent dépliables d'un toucher sur l'icône « i ».
    let seenCredits = '';
    const collapseCredits = () => {
      const credits = container.querySelector('.maplibregl-ctrl-attrib');
      if (!credits || credits.textContent === seenCredits) return;
      seenCredits = credits.textContent ?? '';
      credits.classList.remove('maplibregl-compact-show');
      credits.removeAttribute('open');
    };
    instance.on('sourcedata', collapseCredits);
    instance.on('styledata', collapseCredits);
    instance.on('load', () => {
      registerMapImages(instance);
      setReady(true);
      setSharedMap(instance);
    });
    instance.on('moveend', () => {
      const c = instance.getCenter();
      useViewStore.getState().setView({ center: [c.lng, c.lat], zoom: instance.getZoom(), bearing: instance.getBearing() });
    });
    setMap(instance);

    return () => {
      setSharedMap(null);
      setReady(false);
      setMap(null);
      instance.remove();
    };
  }, [setSharedMap]);

  useEffect(() => {
    if (map && ready) applyMapState(map, { theme, base, overlays, restrictedMode, view3d, dim });
  }, [map, ready, theme, base, overlays, restrictedMode, view3d, dim]);

  // Économie de batterie : un pixel par pixel css, soit deux à quatre fois moins de pixels à dessiner.
  useEffect(() => {
    if (map && ready) map.setPixelRatio(saver ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  }, [map, ready, saver]);

  // Pendant le suivi, le contrôleur de caméra dessine le repère image par image ; pendant le survol, c'est celui du survol.
  useEffect(() => {
    if (!map || !ready || follow !== 'off' || flying) return;
    const image = vehicle ? ensureVehicleImage(map, vehicle.icon, vehicle.color) : null;
    (map.getSource(SRC.position) as GeoJSONSource | undefined)?.setData(positionFeatures(fix, heading, image));
  }, [map, ready, fix, heading, vehicle, follow, flying]);

  useView3d(map, ready);
  useFollowCamera(map, ready);
  useRouteMap(map, ready);
  useTrackMap(map, ready);
  useTraceMarkers(map, ready);
  useEventsMap(map, ready);
  usePoiMap(map, ready);
  useMarksMap(map, ready);
  useToolsMap(map, ready);
  usePickPoint(map, ready);
  useTripMap(map, ready);
  useQuickNavMap(map, ready);
  useNavMap(map, ready);
  useGroupMap(map, ready);

  if (error) {
    return (
      <div role="alert" className="absolute inset-0 grid place-items-center bg-surface p-8 text-center">
        <p className="max-w-sm text-fg">
          Impossible d'initialiser la carte (WebGL requis).
          <span className="mt-2 block text-sm text-muted">{error}</span>
        </p>
      </div>
    );
  }

  // MapLibre impose position: relative à son conteneur : on le place dans un parent absolu.
  return (
    <div className="absolute inset-0 bg-surface-2">
      <div ref={containerRef} role="application" aria-label="Carte" className="size-full" />
    </div>
  );
}
