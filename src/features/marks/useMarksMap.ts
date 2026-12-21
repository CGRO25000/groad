import type { Feature, Point } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { pointFeature, setData } from '@/features/map/geojson';
import { ensureBadge } from '@/features/map/mapImages';
import { MARK_LAYER } from '@/features/map/style/layers';
import { SRC } from '@/features/map/style/sources';
import { useMeasureStore } from '@/features/measure/measureStore';
import { usePoiStore } from '@/features/poi/poiStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { MARK_INFO } from './marks';
import { useMarksStore } from './marksStore';

const LABEL_CHARS = 28;

// Repères posés en roulant : toujours visibles, touchables pour ouvrir leur fiche.
export function useMarksMap(map: MapLibreMap | null, ready: boolean) {
  const marks = useMarksStore((s) => s.marks);
  const focusId = useMarksStore((s) => s.focusId);

  useEffect(() => {
    if (!map || !ready) return;
    const features: Feature<Point>[] = marks.map((mark) => {
      const info = MARK_INFO[mark.kind];
      const note = mark.note ?? '';
      return pointFeature(mark.lngLat, {
        icon: ensureBadge(map, info.color, `mark:${mark.kind}`, { glyph: info.glyph }),
        label: note.length > LABEL_CHARS ? `${note.slice(0, LABEL_CHARS - 1)}…` : note,
        markId: mark.id,
        selected: mark.id === focusId ? 1 : 0,
      });
    });
    setData(map, SRC.marks, { type: 'FeatureCollection', features });
  }, [map, ready, marks, focusId]);

  useEffect(() => {
    if (!map || !ready) return;
    // Pendant la pose d'un point, le choix d'une destination ou une mesure, un toucher sur la carte a un autre sens.
    const busy = () => usePoiStore.getState().placingFor !== null || useMeasureStore.getState().active || (useQuickNavStore.getState().active && useQuickNavStore.getState().picking);
    const onClick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      const id = e.features?.[0]?.properties.markId;
      if (typeof id === 'string' && !busy()) useMarksStore.getState().focus(id);
    };
    const pointer = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const reset = () => {
      map.getCanvas().style.cursor = '';
    };
    map.on('click', MARK_LAYER, onClick);
    map.on('mouseenter', MARK_LAYER, pointer);
    map.on('mouseleave', MARK_LAYER, reset);
    return () => {
      map.off('click', MARK_LAYER, onClick);
      map.off('mouseenter', MARK_LAYER, pointer);
      map.off('mouseleave', MARK_LAYER, reset);
    };
  }, [map, ready]);
}
