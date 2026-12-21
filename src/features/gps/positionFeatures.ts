import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import { circlePolygon } from '@/lib/geo';
import type { Fix } from './gpsStore';

export type PositionCollection = FeatureCollection<Point | Polygon>;

export const EMPTY_POSITION: PositionCollection = { type: 'FeatureCollection', features: [] };

// vehicleImage : image du véhicule actif du garage, qui remplace le point et la flèche de cap.
export function positionFeatures(fix: Fix | null, heading: number | null, vehicleImage: string | null = null): PositionCollection {
  if (!fix) return EMPTY_POSITION;
  const center: [number, number] = [fix.lng, fix.lat];
  const accuracy: Feature<Polygon> = {
    type: 'Feature',
    properties: { kind: 'accuracy' },
    geometry: circlePolygon(center, Math.max(fix.accuracy, 1)),
  };
  const dot: Feature<Point> = {
    type: 'Feature',
    properties: { kind: 'position', heading: heading ?? 0, hasHeading: heading !== null, hasVehicle: vehicleImage !== null, vehicle: vehicleImage ?? '' },
    geometry: { type: 'Point', coordinates: center },
  };
  return { type: 'FeatureCollection', features: [accuracy, dot] };
}
