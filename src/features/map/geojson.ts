import type { Feature, FeatureCollection, LineString, MultiLineString, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '@/lib/geo';

export const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

export function setData(map: MapLibreMap, id: string, data: FeatureCollection) {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
}

export const lineFeature = (coordinates: LngLat[], properties: Record<string, unknown> = {}): Feature<LineString> => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates },
});

export const multiLineFeature = (lines: LngLat[][], properties: Record<string, unknown> = {}): Feature<MultiLineString> => ({
  type: 'Feature',
  properties,
  geometry: { type: 'MultiLineString', coordinates: lines.filter((line) => line.length >= 2) },
});

export const pointFeature = (coordinates: LngLat, properties: Record<string, unknown> = {}): Feature<Point> => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Point', coordinates },
});
