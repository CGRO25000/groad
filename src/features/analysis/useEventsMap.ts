import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { pointFeature, setData } from '@/features/map/geojson';
import { SRC } from '@/features/map/style/sources';
import { useEventsStore } from './eventsStore';
import { KIND_INFO } from './types';

// Repères des passages notables (pentes, voies dégradées, barrières, accès signalés).
export function useEventsMap(map: MapLibreMap | null, ready: boolean) {
  const events = useEventsStore((s) => s.events);
  const selected = useEventsStore((s) => s.selected);

  useEffect(() => {
    if (!map || !ready) return;
    setData(map, SRC.events, {
      type: 'FeatureCollection',
      features: events.map((e, i) =>
        pointFeature(e.lngLat, { level: e.level, glyph: KIND_INFO[e.kind].glyph, selected: i === selected }),
      ),
    });
  }, [map, ready, events, selected]);
}
