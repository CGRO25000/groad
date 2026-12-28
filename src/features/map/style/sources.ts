import type { SourceSpecification } from '@maplibre/maplibre-gl-style-spec';

export const GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const FONT_REGULAR = ['Noto Sans Regular'];
export const FONT_BOLD = ['Noto Sans Bold'];

export const SRC = {
  osm: 'osm',
  topo: 'topo',
  satellite: 'satellite',
  vector: 'openfreemap',
  dem: 'terrain-dem',
  // Relief 3D : source distincte de celle de l'ombrage, comme le recommande MapLibre.
  terrain: 'terrain-3d',
  contours: 'contours',
  hiking: 'waymarked-hiking',
  mtb: 'waymarked-mtb',
  position: 'user-position',
  routesSaved: 'routes-saved',
  routeLine: 'route-line',
  routePoints: 'route-points',
  routeMid: 'route-mid',
  cursor: 'profile-cursor',
  recLive: 'rec-live',
  tracksSaved: 'tracks-saved',
  navLine: 'nav-line',
  navDone: 'nav-done',
  navNext: 'nav-next',
  traceMarks: 'trace-marks',
  events: 'trace-events',
  pois: 'route-pois',
  poiResults: 'poi-results',
  quickDest: 'quick-dest',
  // Repères posés en roulant ; mesure, point cherché par coordonnées.
  marks: 'marks',
  tools: 'tools',
  // Étapes d'un voyage affichées ensemble.
  trip: 'trip-stages',
  // Survol 3D : tronçons colorés par pente, pancartes des localités, flèches des directions.
  flyover: 'flyover',
} as const;

const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';
const DEM_ATTR =
  'Relief : <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Mapzen, USGS, SRTM…</a>';
const WAYMARKED_ATTR = '© <a href="https://waymarkedtrails.org" target="_blank">Waymarked Trails</a>';

export function buildSources(contourTilesUrl: string): Record<string, SourceSpecification> {
  return {
    [SRC.osm]: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: OSM_ATTR,
    },
    [SRC.topo]: {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution:
        'Données © OpenStreetMap, SRTM | Rendu © <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (CC-BY-SA)',
    },
    [SRC.satellite]: {
      type: 'raster',
      tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg'],
      tileSize: 256,
      maxzoom: 14,
      attribution:
        '<a href="https://s2maps.eu" target="_blank">Sentinel-2 cloudless</a> by <a href="https://eox.at" target="_blank">EOX IT Services GmbH</a> (contient des données Copernicus Sentinel modifiées 2021), CC BY-NC-SA 4.0',
    },
    [SRC.vector]: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
    },
    [SRC.dem]: {
      type: 'raster-dem',
      tiles: [TERRARIUM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: DEM_ATTR,
    },
    [SRC.terrain]: {
      type: 'raster-dem',
      tiles: [TERRARIUM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: DEM_ATTR,
    },
    [SRC.contours]: {
      type: 'vector',
      tiles: [contourTilesUrl],
      minzoom: 9,
      maxzoom: 15,
      attribution: DEM_ATTR,
    },
    [SRC.hiking]: {
      type: 'raster',
      tiles: ['https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 18,
      attribution: WAYMARKED_ATTR,
    },
    [SRC.mtb]: {
      type: 'raster',
      tiles: ['https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 18,
      attribution: WAYMARKED_ATTR,
    },
    // Sources de données de l'application : alimentées par setData, jamais recréées.
    ...Object.fromEntries(
      [
        SRC.position,
        SRC.routesSaved,
        SRC.routeLine,
        SRC.routePoints,
        SRC.routeMid,
        SRC.cursor,
        SRC.recLive,
        SRC.tracksSaved,
        SRC.navLine,
        SRC.navDone,
        SRC.navNext,
        SRC.traceMarks,
        SRC.events,
        SRC.pois,
        SRC.poiResults,
        SRC.quickDest,
        SRC.marks,
        SRC.tools,
        SRC.trip,
        SRC.flyover,
      ].map((id) => [
        id,
        { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as const,
      ]),
    ),
  };
}
