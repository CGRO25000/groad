import mlcontour from 'maplibre-contour';
import { addProtocol } from 'maplibre-gl';
import { TERRARIUM_URL } from './sources';

// Altitude minor/major (m) selon le zoom.
const THRESHOLDS = { 10: [200, 1000], 11: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] };

let tilesUrl: string | undefined;

// Les courbes de niveau sont calculées dans un worker à partir des tuiles d'altitude (aucun serveur dédié).
export function getContourTilesUrl(): string {
  if (!tilesUrl) {
    const dem = new mlcontour.DemSource({
      url: TERRARIUM_URL,
      encoding: 'terrarium',
      maxzoom: 13,
      worker: true,
    });
    dem.setupMaplibre({ addProtocol } as unknown as Parameters<typeof dem.setupMaplibre>[0]);
    tilesUrl = dem.contourProtocolUrl({
      thresholds: THRESHOLDS,
      contourLayer: 'contours',
      elevationKey: 'ele',
      levelKey: 'level',
      overzoom: 1,
    });
  }
  return tilesUrl;
}
