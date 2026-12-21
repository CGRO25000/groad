import type { Feature, Point } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { useCoordsStore } from '@/features/coords/coordsStore';
import { lineFeature, pointFeature, setData } from '@/features/map/geojson';
import { ensureBadge } from '@/features/map/mapImages';
import { SRC } from '@/features/map/style/sources';
import { formatDistance } from '@/lib/format';
import { cumulativeAt } from './measure';
import { useMeasureStore } from './measureStore';

// Outils posés sur la carte : points et ligne de mesure, point trouvé par ses coordonnées ; en mode mesure, un toucher ajoute un point.
export function useToolsMap(map: MapLibreMap | null, ready: boolean) {
  const points = useMeasureStore((s) => s.points);
  const measuring = useMeasureStore((s) => s.active);
  const target = useCoordsStore((s) => s.target);

  useEffect(() => {
    if (!map || !ready) return;
    const cum = cumulativeAt(points);
    const features: Feature[] = [];
    if (points.length >= 2) features.push(lineFeature(points, { k: 'line' }));
    points.forEach((point, i) => features.push(pointFeature(point, { k: 'point', label: i === 0 ? 'A' : formatDistance(cum[i]) })));
    if (target) features.push(pointFeature(target.lngLat, { k: 'target', icon: ensureBadge(map, '#7c3aed', 'target', { glyph: '⌖' }), label: target.label }) as Feature<Point>);
    setData(map, SRC.tools, { type: 'FeatureCollection', features });
  }, [map, ready, points, target]);

  useEffect(() => {
    if (!map || !ready || !measuring) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (e: { lngLat: { lng: number; lat: number } }) => useMeasureStore.getState().add([e.lngLat.lng, e.lngLat.lat]);
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      canvas.style.cursor = '';
    };
  }, [map, ready, measuring]);
}
