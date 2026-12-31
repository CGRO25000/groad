import type { Feature } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { lineFeature, pointFeature, setData } from '@/features/map/geojson';
import { ensureBadge, ensurePin } from '@/features/map/mapImages';
import { SRC } from '@/features/map/style/sources';
import { poiCaption, POI_INFO } from '@/features/poi/poi';
import { useRoutesStore } from '@/features/routes/routesStore';
import { routePath } from '@/features/routing/path';
import { dayColor, useTripMapStore } from './tripMapStore';
import { useTripsStore } from './tripsStore';

// Toutes les étapes du voyage affiché: un trait par jour, avec le numéro du jour au départ de chaque étape et les points d'intérêt de chaque jour.
export function useTripMap(map: MapLibreMap | null, ready: boolean) {
  const tripId = useTripMapStore((s) => s.tripId);
  const trip = useTripsStore((s) => s.trips.find((t) => t.id === tripId) ?? null);
  const routes = useRoutesStore((s) => s.routes);

  useEffect(() => {
    if (!map || !ready) return;
    const features: Feature[] = [];
    if (trip) {
      trip.stageIds.forEach((id, i) => {
        const route = routes.find((r) => r.id === id);
        const coords = route ? routePath(route) : [];
        if (coords.length < 2) return;
        const color = dayColor(i + 1);
        features.push(lineFeature(coords, { k: 'line', color }));
        features.push(pointFeature(coords[0], { k: 'label', icon: ensureBadge(map, color, `day-${i + 1}`, { glyph: String(i + 1) }), label: `Jour ${i + 1}` }));
        if (route && id === trip.stageIds.at(-1)) {
          features.push(pointFeature(coords[coords.length - 1], { k: 'poi', icon: ensurePin(map, '#111827', 'finish', { checker: true }), name: 'Arrivée', sub: '' }));
        }
        for (const poi of route?.pois ?? []) {
          const info = POI_INFO[poi.kind];
          features.push(pointFeature(poi.lngLat, { k: 'poi', icon: ensurePin(map, info.color, poi.kind, { glyph: info.glyph }), ...poiCaption(poi.kind, poi.name) }));
        }
      });
    }
    setData(map, SRC.trip, { type: 'FeatureCollection', features });
  }, [map, ready, trip, routes]);
}
