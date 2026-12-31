import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { BaseId, OverlayId, OverlayState, RestrictedMode } from '../catalog';
import type { Theme } from '@/features/settings/theme';
import { PALETTES, type Palette } from './palette';
import { FONT_BOLD, FONT_REGULAR, SRC } from './sources';

export interface MapState {
  theme: Theme;
  base: BaseId;
  overlays: OverlayState;
  // Pour qui la couche « accès restreint » signale les voies fermées (véhicule motorisé par défaut).
  restrictedMode?: RestrictedMode;
  // Vue 3D : bâtiments en volume.
  view3d?: boolean;
  // Navigation en cours : routes et chemins du fond de carte atténués pour faire ressortir le parcours suivi.
  dim?: boolean;
}

export type LayerGroup = `base:${BaseId}` | `overlay:${OverlayId}`;

const expr = (x: unknown) => x as ExpressionSpecification;
const filter = (x: unknown) => x as FilterSpecification;
const group = (g: LayerGroup) => ({ metadata: { group: g } });

export function groupOf(layer: LayerSpecification): LayerGroup | undefined {
  return (layer.metadata as { group?: LayerGroup } | undefined)?.group;
}

export function isGroupVisible(g: LayerGroup, state: MapState): boolean {
  const [kind, id] = g.split(':') as ['base' | 'overlay', string];
  return kind === 'base' ? state.base === id : state.overlays[id as OverlayId];
}

const zoomInterp = (stops: [number, number][], base = 1.4) =>
  expr(['interpolate', ['exponential', base], ['zoom'], ...stops.flat()]);

const rasterPaint = (p: Palette) => ({
  'raster-brightness-max': p.rasterBrightnessMax,
  'raster-saturation': p.rasterSaturation,
  'raster-contrast': p.rasterContrast,
});

const textLayout = (size: unknown, font = FONT_REGULAR) => ({
  'text-font': font,
  'text-size': expr(size),
  'text-max-width': 8,
  'text-padding': 4,
});

const textPaint = (p: Palette, color = p.text) => ({
  'text-color': color,
  'text-halo-color': p.textHalo,
  'text-halo-width': 1.4,
});

// Texte sous un lieu : son nom en gras, puis sa catégorie en plus petit (propriétés name et sub du repère).
const poiLabel = (size: number) => ({
  'text-field': expr(['format', ['coalesce', ['get', 'name'], ''], {}, ['coalesce', ['get', 'sub'], ''], { 'font-scale': 0.8 }]),
  'text-font': FONT_BOLD,
  'text-size': size,
  'text-offset': [0, 0.25] as [number, number],
  'text-anchor': 'top' as const,
  'text-max-width': 9,
  'text-optional': true,
});

function rasterBases(p: Palette): LayerSpecification[] {
  return (['osm', 'topo', 'satellite'] as const).map(
    (id): LayerSpecification => ({
      id: `base-${id}`,
      type: 'raster',
      source: SRC[id],
      paint: rasterPaint(p),
      ...group(`base:${id}`),
    }),
  );
}

// À l'échelle d'un pays, les routes secondaires formeraient un fouillis : chaque classe n'apparaît qu'à partir d'un zoom.
const ROAD_MIN_ZOOM: [string, number][] = [['motorway', 0], ['trunk', 0], ['primary', 8], ['secondary', 9], ['tertiary', 10], ['minor', 11]];
const roadsAtZoom = ['any', ...ROAD_MIN_ZOOM.map(([cls, zoom]) => ['all', ['==', ['get', 'class'], cls], ['>=', ['zoom'], zoom]])];
const roadWidthByClass = [
  'match',
  ['get', 'class'],
  'motorway',
  4,
  'trunk',
  3.6,
  'primary',
  3.2,
  'secondary',
  2.8,
  'tertiary',
  2.4,
  'minor',
  2,
  'service',
  1.2,
  1,
];
const scaledRoadWidth = (k0: number, k1: number, extra = 0) =>
  expr([
    'interpolate',
    ['exponential', 1.5],
    ['zoom'],
    6,
    ['+', ['*', k0, roadWidthByClass], extra],
    17,
    ['+', ['*', k1, roadWidthByClass], extra],
  ]);

function placeLabel(
  id: string,
  p: Palette,
  classes: string[],
  zooms: { min: number; max?: number },
  sizes: [number, number][],
  bold = false,
): LayerSpecification {
  return {
    id,
    type: 'symbol',
    source: SRC.vector,
    'source-layer': 'place',
    filter: filter(['in', ['get', 'class'], ['literal', classes]]),
    minzoom: zooms.min,
    ...(zooms.max !== undefined ? { maxzoom: zooms.max } : {}),
    layout: {
      ...textLayout(['interpolate', ['linear'], ['zoom'], ...sizes.flat()], bold ? FONT_BOLD : FONT_REGULAR),
      'text-field': ['get', 'name'],
      'symbol-sort-key': expr(['get', 'rank']),
    },
    paint: textPaint(p),
    ...group('base:vector'),
  };
}

function vectorBase(p: Palette): LayerSpecification[] {
  const base = { source: SRC.vector, ...group('base:vector') };
  const roadFilter = filter([
    'all',
    roadsAtZoom,
    ['!=', ['get', 'brunnel'], 'tunnel'],
  ]);
  const serviceFilter = filter(['all', ['==', ['get', 'class'], 'service'], ['!=', ['get', 'brunnel'], 'tunnel']]);
  const roadFillColor = (cls: unknown) =>
    expr(['match', cls, ['motorway', 'trunk'], p.roadMotorway, ['primary', 'secondary'], p.roadMajor, p.roadMinor]);
  const roundLine = { 'line-cap': 'round', 'line-join': 'round' } as const;

  return [
    { id: 'vec-background', type: 'background', paint: { 'background-color': p.background }, ...group('base:vector') },
    {
      id: 'vec-landcover',
      type: 'fill',
      ...base,
      'source-layer': 'landcover',
      paint: {
        'fill-color': expr([
          'match',
          ['get', 'class'],
          'wood',
          p.wood,
          'grass',
          p.grass,
          'farmland',
          p.farmland,
          'wetland',
          p.wetland,
          'sand',
          p.sand,
          'rock',
          p.rock,
          'ice',
          p.ice,
          p.grass,
        ]),
      },
    },
    {
      id: 'vec-landuse',
      type: 'fill',
      ...base,
      'source-layer': 'landuse',
      filter: filter([
        'in',
        ['get', 'class'],
        ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail', 'cemetery', 'military', 'quarry']],
      ]),
      paint: {
        'fill-color': expr(['match', ['get', 'class'], ['residential', 'suburb', 'neighbourhood'], p.residential, p.landuse]),
      },
    },
    {
      id: 'vec-park',
      type: 'fill',
      ...base,
      'source-layer': 'park',
      paint: { 'fill-color': p.park, 'fill-opacity': 0.5 },
    },
    { id: 'vec-water', type: 'fill', ...base, 'source-layer': 'water', paint: { 'fill-color': p.water } },
    {
      id: 'vec-waterway',
      type: 'line',
      ...base,
      'source-layer': 'waterway',
      filter: filter(['in', ['get', 'class'], ['literal', ['river', 'stream', 'canal']]]),
      layout: roundLine,
      paint: { 'line-color': p.waterway, 'line-width': zoomInterp([[8, 0.6], [14, 1.6], [18, 4]]) },
    },
    {
      id: 'vec-building',
      type: 'fill',
      ...base,
      'source-layer': 'building',
      minzoom: 13,
      paint: { 'fill-color': p.building },
    },
    {
      id: 'vec-boundary',
      type: 'line',
      ...base,
      'source-layer': 'boundary',
      filter: filter(['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1], ['any', ['<=', ['get', 'admin_level'], 2], ['>=', ['zoom'], 8]]]),
      paint: {
        'line-color': p.boundary,
        'line-width': zoomInterp([[2, 0.6], [10, 1.4]]),
        'line-dasharray': [3, 2],
      },
    },
    {
      id: 'vec-rail',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: filter(['==', ['get', 'class'], 'rail']),
      paint: { 'line-color': p.rail, 'line-width': zoomInterp([[11, 0.6], [16, 1.6]]), 'line-dasharray': [4, 3] },
    },
    {
      id: 'vec-road-casing',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      filter: roadFilter,
      layout: roundLine,
      paint: { 'line-color': p.roadCasing, 'line-width': scaledRoadWidth(0.35, 3.2, 1) },
    },
    {
      id: 'vec-service-casing',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: serviceFilter,
      layout: roundLine,
      paint: { 'line-color': p.roadCasing, 'line-width': scaledRoadWidth(0.35, 3.2, 1) },
    },
    {
      id: 'vec-road',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      filter: roadFilter,
      layout: roundLine,
      paint: { 'line-color': roadFillColor(['get', 'class']), 'line-width': scaledRoadWidth(0.35, 3.2) },
    },
    {
      id: 'vec-service',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: serviceFilter,
      layout: roundLine,
      paint: { 'line-color': p.roadMinor, 'line-width': scaledRoadWidth(0.35, 3.2) },
    },
    {
      id: 'vec-track',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: filter(['==', ['get', 'class'], 'track']),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.roadUnpaved, 'line-width': zoomInterp([[11, 0.6], [17, 3]]), 'line-dasharray': [3, 1.5] },
    },
    {
      id: 'vec-path',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: filter(['==', ['get', 'class'], 'path']),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.rail, 'line-width': zoomInterp([[12, 0.5], [17, 2]]), 'line-dasharray': [1.5, 1.5] },
    },
    {
      id: 'vec-water-label',
      type: 'symbol',
      ...base,
      'source-layer': 'water_name',
      layout: { ...textLayout(['interpolate', ['linear'], ['zoom'], 4, 10, 14, 13]), 'text-field': ['get', 'name'] },
      paint: textPaint(p, p.textWater),
    },
    {
      id: 'vec-road-label',
      type: 'symbol',
      ...base,
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        ...textLayout(11),
        'symbol-placement': 'line',
        'text-field': ['get', 'name'],
      },
      paint: textPaint(p),
    },
    {
      id: 'vec-peak-label',
      type: 'symbol',
      ...base,
      'source-layer': 'mountain_peak',
      minzoom: 10,
      filter: filter(['has', 'name']),
      layout: {
        ...textLayout(11),
        'text-field': expr([
          'case',
          ['has', 'ele'],
          ['concat', ['get', 'name'], '\n', ['to-string', ['get', 'ele']], ' m'],
          ['get', 'name'],
        ]),
        'symbol-sort-key': expr(['get', 'rank']),
      },
      paint: textPaint(p),
    },
    placeLabel('vec-place-village', p, ['village', 'suburb', 'hamlet', 'neighbourhood'], { min: 11 }, [[11, 10], [16, 14]]),
    placeLabel('vec-place-town', p, ['town'], { min: 9 }, [[9, 11], [14, 16]]),
    placeLabel('vec-place-city', p, ['city'], { min: 4 }, [[4, 11], [12, 20]], true),
    placeLabel('vec-place-state', p, ['state', 'province'], { min: 4, max: 9 }, [[4, 10], [8, 13]]),
    placeLabel('vec-place-country', p, ['country'], { min: 2, max: 8 }, [[2, 11], [6, 17]], true),
  ];
}

function trackOverlay(p: Palette): LayerSpecification[] {
  const base = { source: SRC.vector, 'source-layer': 'transportation', ...group('overlay:tracks') };
  const trackFilter = filter(['==', ['get', 'class'], 'track']);
  const pathFilter = filter([
    'all',
    ['==', ['get', 'class'], 'path'],
    ['in', ['get', 'subclass'], ['literal', ['path', 'bridleway']]],
  ]);
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;

  return [
    {
      id: 'tracks-unpaved',
      type: 'line',
      ...base,
      minzoom: 9,
      filter: filter([
        'all',
        ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor', 'service']]],
        ['==', ['get', 'surface'], 'unpaved'],
      ]),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.roadUnpaved, 'line-width': zoomInterp([[9, 1], [14, 2.4], [18, 6]]), 'line-dasharray': [2, 1] },
    },
    {
      id: 'tracks-track-casing',
      type: 'line',
      ...base,
      minzoom: 9,
      filter: trackFilter,
      layout: round,
      paint: {
        'line-color': p.trackCasing,
        'line-opacity': 0.85,
        'line-width': zoomInterp([[9, 1.6], [14, 4.4], [18, 9]]),
      },
    },
    {
      id: 'tracks-track',
      type: 'line',
      ...base,
      minzoom: 9,
      filter: trackFilter,
      layout: round,
      paint: { 'line-color': p.trackSolid, 'line-width': zoomInterp([[9, 0.9], [14, 2.6], [18, 6]]) },
    },
    {
      id: 'tracks-path',
      type: 'line',
      ...base,
      minzoom: 11,
      filter: pathFilter,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.trackPath, 'line-width': zoomInterp([[11, 1], [14, 2], [18, 4]]), 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'tracks-restricted',
      type: 'line',
      ...base,
      minzoom: 11,
      filter: filter([
        'all',
        ['in', ['get', 'access'], ['literal', ['no', 'private']]],
        ['in', ['get', 'class'], ['literal', ['track', 'path', 'minor', 'tertiary', 'secondary']]],
      ]),
      layout: round,
      paint: { 'line-color': p.restricted, 'line-width': zoomInterp([[11, 2], [16, 4]]), 'line-dasharray': [0.1, 2.2] },
    },
    {
      id: 'tracks-label',
      type: 'symbol',
      source: SRC.vector,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: filter(['in', ['get', 'class'], ['literal', ['track', 'path']]]),
      layout: { ...textLayout(11), 'symbol-placement': 'line', 'text-field': ['get', 'name'] },
      paint: textPaint(p),
      ...group('overlay:tracks'),
    },
  ];
}

const CLOSED = ['no', 'private'];

// Voies signalées fermées ou privées dans OpenStreetMap, selon le mode de déplacement. Les tuiles du fond de carte ne portent que
// les clés access, bicycle et foot : une interdiction notée autrement (motor_vehicle, ayants droit, saisonnière) n'y figure pas.
export function restrictedFilter(mode: RestrictedMode): FilterSpecification {
  const closed = (key: string) => ['in', ['get', key], ['literal', CLOSED]];
  if (mode === 'motor') {
    return filter(['all', closed('access'), ['in', ['get', 'class'], ['literal', ['track', 'service', 'minor', 'tertiary', 'secondary']]]]);
  }
  const key = mode === 'bike' ? 'bicycle' : 'foot';
  return filter(['all', ['any', closed('access'), closed(key)], ['in', ['get', 'class'], ['literal', ['track', 'path', 'service', 'minor']]]]);
}

function restrictedOverlay(p: Palette, mode: RestrictedMode): LayerSpecification[] {
  const base = {
    source: SRC.vector,
    'source-layer': 'transportation',
    minzoom: 10,
    filter: restrictedFilter(mode),
    layout: { 'line-cap': 'butt', 'line-join': 'round' } as const,
    ...group('overlay:restricted'),
  };
  return [
    {
      id: 'restricted-casing',
      type: 'line',
      ...base,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.textHalo, 'line-opacity': 0.85, 'line-width': zoomInterp([[10, 3.5], [14, 6.5], [18, 11]]) },
    },
    {
      id: 'restricted-line',
      type: 'line',
      ...base,
      paint: { 'line-color': p.restricted, 'line-width': zoomInterp([[10, 1.8], [14, 3.6], [18, 7]]), 'line-dasharray': [2, 1.2] },
    },
  ];
}

function reliefOverlays(p: Palette): LayerSpecification[] {
  const contour = { source: SRC.contours, 'source-layer': 'contours' };
  return [
    {
      id: 'hillshade',
      type: 'hillshade',
      source: SRC.dem,
      paint: {
        'hillshade-exaggeration': 0.35,
        'hillshade-shadow-color': p.hillShadow,
        'hillshade-highlight-color': p.hillHighlight,
        'hillshade-accent-color': p.hillAccent,
      },
      ...group('overlay:hillshade'),
    },
    {
      id: 'contours-minor',
      type: 'line',
      ...contour,
      minzoom: 10,
      filter: filter(['==', ['get', 'level'], 0]),
      paint: { 'line-color': p.contour, 'line-opacity': 0.75, 'line-width': zoomInterp([[10, 0.3], [15, 0.9]]) },
      ...group('overlay:contours'),
    },
    {
      id: 'contours-major',
      type: 'line',
      ...contour,
      minzoom: 10,
      filter: filter(['==', ['get', 'level'], 1]),
      paint: { 'line-color': p.contourMajor, 'line-width': zoomInterp([[10, 0.6], [15, 1.6]]) },
      ...group('overlay:contours'),
    },
    {
      id: 'contours-label',
      type: 'symbol',
      ...contour,
      minzoom: 12,
      filter: filter(['==', ['get', 'level'], 1]),
      layout: {
        ...textLayout(10),
        'symbol-placement': 'line',
        'text-field': expr(['concat', ['to-string', ['get', 'ele']], ' m']),
      },
      paint: textPaint(p, p.contourLabel),
      ...group('overlay:contours'),
    },
  ];
}

function marked(p: Palette): LayerSpecification[] {
  return (['hiking', 'mtb'] as const).map(
    (id): LayerSpecification => ({
      id: `overlay-${id}`,
      type: 'raster',
      source: SRC[id],
      paint: { ...rasterPaint(p), 'raster-opacity': 0.9 },
      ...group(`overlay:${id}`),
    }),
  );
}

// Bâtiments en volume, visibles seulement en vue 3D (sinon les tuiles vectorielles ne seraient pas chargées pour rien).
function buildings3d(p: Palette, on: boolean): LayerSpecification[] {
  return [
    {
      id: 'buildings-3d',
      type: 'fill-extrusion',
      source: SRC.vector,
      'source-layer': 'building',
      minzoom: 14,
      layout: { visibility: on ? 'visible' : 'none' },
      paint: {
        'fill-extrusion-color': p.building,
        'fill-extrusion-height': expr(['coalesce', ['get', 'render_height'], 6]),
        'fill-extrusion-base': expr(['coalesce', ['get', 'render_min_height'], 0]),
        'fill-extrusion-opacity': 0.85,
      },
    },
  ];
}

export const ROUTE_LAYER = {
  points: 'route-points',
  pointsHit: 'route-points-hit',
  midHit: 'route-mid-hit',
  lineHit: 'route-line-hit',
  savedLine: 'routes-saved-line',
} as const;

// Écran tactile (pointeur « grossier ») : l'édition du tracé se fait au doigt.
const touchScreen = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

// Repères des lieux : points d'intérêt du parcours (et photos) et résultats de recherche, touchables.
export const POI_LAYER = 'route-pois';
export const POI_RESULTS_LAYER = 'poi-results';

// Couleur d'une portion d'itinéraire selon sa propriété `kind` (route, piste, sentier) ; couleur de parcours si inconnue.
const surfaceColor = (p: Palette) =>
  expr([
    'match',
    ['get', 'kind'],
    'road',
    p.surfaceRoad,
    'cobble',
    p.surfaceCobble,
    'gravel',
    p.surfaceGravel,
    'track',
    p.surfaceTrack,
    'rough',
    p.surfaceRough,
    'path',
    p.surfacePath,
    p.route,
  ]);

function routeLayers(p: Palette): LayerSpecification[] {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const vertexColor = expr(['match', ['get', 'role'], 'start', p.routeStart, 'end', p.routeEnd, '#ffffff']);
  const lineColor = surfaceColor(p);
  // Doigt : poignées d'édition plus grosses, zones de saisie plus larges.
  const touch = touchScreen();
  return [
    {
      id: 'routes-saved-halo',
      type: 'line',
      source: SRC.routesSaved,
      layout: round,
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.4, 'line-blur': 3, 'line-width': zoomInterp([[8, 10], [16, 22]]) },
    },
    {
      id: 'routes-saved-casing',
      type: 'line',
      source: SRC.routesSaved,
      layout: round,
      paint: { 'line-color': p.routeCasing, 'line-width': zoomInterp([[8, 6], [16, 13]]) },
    },
    {
      id: ROUTE_LAYER.savedLine,
      type: 'line',
      source: SRC.routesSaved,
      layout: round,
      paint: { 'line-color': lineColor, 'line-width': zoomInterp([[8, 3.5], [16, 8]]) },
    },
    {
      id: 'route-casing',
      type: 'line',
      source: SRC.routeLine,
      layout: round,
      paint: { 'line-color': p.routeCasing, 'line-opacity': 0.9, 'line-width': zoomInterp([[8, 5.5], [17, 12]]) },
    },
    {
      id: 'route-line',
      type: 'line',
      source: SRC.routeLine,
      filter: filter(['!=', ['get', 'dashed'], true]),
      layout: round,
      paint: { 'line-color': lineColor, 'line-width': zoomInterp([[8, 3.5], [17, 8]]) },
    },
    {
      id: 'route-line-dashed',
      type: 'line',
      source: SRC.routeLine,
      filter: filter(['==', ['get', 'dashed'], true]),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.route, 'line-width': zoomInterp([[8, 2.5], [17, 6]]), 'line-dasharray': [1.5, 1.2] },
    },
    {
      id: ROUTE_LAYER.lineHit,
      type: 'line',
      source: SRC.routeLine,
      layout: round,
      paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 26 },
    },
    {
      id: 'route-arrows',
      type: 'symbol',
      source: SRC.routeLine,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 110,
        'icon-image': 'route-chevron',
        'icon-size': 0.8,
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: 'route-mid',
      type: 'circle',
      source: SRC.routeMid,
      paint: {
        'circle-radius': touch ? 7 : 5,
        'circle-color': '#ffffff',
        'circle-opacity': 0.8,
        'circle-stroke-color': p.route,
        'circle-stroke-width': 2,
      },
    },
    {
      id: ROUTE_LAYER.points,
      type: 'circle',
      source: SRC.routePoints,
      paint: {
        'circle-radius': expr(['case', ['get', 'selected'], touch ? 15 : 11, touch ? 11 : 8]),
        'circle-color': vertexColor,
        'circle-stroke-color': expr(['case', ['get', 'selected'], p.route, p.routeCasing]),
        'circle-stroke-width': expr(['case', ['get', 'selected'], 4, 2.5]),
      },
    },
    {
      id: ROUTE_LAYER.midHit,
      type: 'circle',
      source: SRC.routeMid,
      paint: { 'circle-radius': touch ? 24 : 16, 'circle-opacity': 0, 'circle-stroke-opacity': 0 },
    },
    {
      id: ROUTE_LAYER.pointsHit,
      type: 'circle',
      source: SRC.routePoints,
      paint: { 'circle-radius': touch ? 28 : 20, 'circle-opacity': 0, 'circle-stroke-opacity': 0 },
    },
    {
      id: 'profile-cursor',
      type: 'circle',
      source: SRC.cursor,
      paint: {
        'circle-radius': 7,
        'circle-color': p.route,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    },
  ];
}

// Survol 3D : le parcours coloré par niveau de pente, par-dessus le parcours affiché et sous la partie déjà survolée.
function flyoverLine(p: Palette): LayerSpecification[] {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const slope = filter(['==', ['get', 'k'], 'slope']);
  return [
    { id: 'fly-slope-casing', type: 'line', source: SRC.flyover, filter: slope, layout: round, paint: { 'line-color': p.routeCasing, 'line-opacity': 0.9, 'line-width': zoomInterp([[8, 7], [17, 15]]) } },
    { id: 'fly-slope-line', type: 'line', source: SRC.flyover, filter: slope, layout: round, paint: { 'line-color': expr(['get', 'color']), 'line-width': zoomInterp([[8, 4.5], [17, 11]]) } },
  ];
}

// Survol 3D : pancartes des localités traversées, pourcentages des tronçons raides et flèches des directions.
function flyoverSymbols(): LayerSpecification[] {
  const kind = (k: string) => filter(['==', ['get', 'k'], k]);
  return [
    {
      id: 'fly-turns',
      type: 'symbol',
      source: SRC.flyover,
      filter: kind('turn'),
      minzoom: 12,
      layout: { 'icon-image': expr(['get', 'icon']), 'icon-size': 0.65, 'icon-padding': 6, 'icon-allow-overlap': false, 'symbol-sort-key': expr(['get', 'sort']) },
    },
    {
      id: 'fly-slope-labels',
      type: 'symbol',
      source: SRC.flyover,
      filter: kind('slopeLabel'),
      minzoom: 11,
      layout: { 'text-field': expr(['get', 'text']), 'text-font': FONT_BOLD, 'text-size': 12, 'text-padding': 4, 'text-allow-overlap': false },
      paint: { 'text-color': expr(['get', 'ink']), 'text-halo-color': expr(['get', 'color']), 'text-halo-width': 3.2 },
    },
    { id: 'fly-sign-dot', type: 'circle', source: SRC.flyover, filter: kind('sign'), paint: { 'circle-radius': 4.5, 'circle-color': '#ffffff', 'circle-stroke-color': '#111827', 'circle-stroke-width': 2.5 } },
    {
      id: 'fly-signs',
      type: 'symbol',
      source: SRC.flyover,
      filter: kind('sign'),
      layout: {
        'icon-image': 'fly-sign',
        'icon-text-fit': 'both',
        'icon-text-fit-padding': [3, 8, 3, 8],
        'text-field': expr(['get', 'name']),
        'text-font': FONT_BOLD,
        'text-size': expr(['match', ['get', 'cls'], 'city', 16, 'town', 15, 'village', 14, 13]),
        'text-anchor': 'bottom',
        'text-offset': [0, -1.1],
        'text-max-width': 10,
        'text-allow-overlap': false,
        'icon-allow-overlap': false,
        'symbol-sort-key': expr(['get', 'sort']),
      },
      paint: { 'text-color': '#111827' },
    },
  ];
}

// Traces enregistrées par GPS (violet) et guidage en cours : parcours coloré par type de voie, partie déjà faite par-dessus en gris.
function trackLayers(p: Palette): LayerSpecification[] {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return [
    {
      id: 'tracks-saved-halo',
      type: 'line',
      source: SRC.tracksSaved,
      layout: round,
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.4, 'line-blur': 3, 'line-width': zoomInterp([[8, 10], [16, 22]]) },
    },
    {
      id: 'tracks-saved-casing',
      type: 'line',
      source: SRC.tracksSaved,
      layout: round,
      paint: { 'line-color': p.routeCasing, 'line-width': zoomInterp([[8, 6], [16, 13]]) },
    },
    {
      id: 'tracks-saved-line',
      type: 'line',
      source: SRC.tracksSaved,
      layout: round,
      paint: { 'line-color': expr(['coalesce', ['get', 'color'], p.recorded]), 'line-width': zoomInterp([[8, 3.5], [16, 8]]) },
    },
    {
      id: 'rec-live-casing',
      type: 'line',
      source: SRC.recLive,
      layout: round,
      paint: { 'line-color': p.routeCasing, 'line-opacity': 0.9, 'line-width': zoomInterp([[8, 5.5], [17, 12]]) },
    },
    {
      id: 'rec-live-line',
      type: 'line',
      source: SRC.recLive,
      layout: round,
      paint: { 'line-color': p.recorded, 'line-width': zoomInterp([[8, 3.5], [17, 8]]) },
    },
    {
      id: 'nav-casing',
      type: 'line',
      source: SRC.navLine,
      layout: round,
      paint: { 'line-color': p.routeCasing, 'line-opacity': 0.9, 'line-width': zoomInterp([[8, 6.5], [17, 14]]) },
    },
    {
      id: 'nav-todo',
      type: 'line',
      source: SRC.navLine,
      layout: round,
      paint: { 'line-color': surfaceColor(p), 'line-width': zoomInterp([[8, 4.5], [17, 10]]) },
    },
    {
      id: 'nav-arrows',
      type: 'symbol',
      source: SRC.navLine,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 90,
        'icon-image': 'route-chevron',
        'icon-size': 0.9,
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: 'nav-done',
      type: 'line',
      source: SRC.navDone,
      layout: round,
      paint: { 'line-color': p.navDone, 'line-width': zoomInterp([[8, 5], [17, 10.5]]) },
    },
    {
      id: 'nav-next',
      type: 'circle',
      source: SRC.navNext,
      paint: {
        'circle-radius': 9,
        'circle-color': '#ffffff',
        'circle-stroke-color': '#111827',
        'circle-stroke-width': 3.5,
      },
    },
    {
      id: 'trace-events',
      type: 'circle',
      source: SRC.events,
      paint: {
        'circle-radius': expr(['case', ['get', 'selected'], 15, 10]),
        'circle-color': '#ffffff',
        'circle-stroke-width': 3.5,
        'circle-stroke-color': expr(['match', ['get', 'level'], 3, '#dc2626', 2, '#f97316', '#eab308']),
      },
    },
    {
      id: 'trace-events-glyph',
      type: 'symbol',
      source: SRC.events,
      layout: {
        'text-field': expr(['get', 'glyph']),
        'text-font': FONT_BOLD,
        'text-size': expr(['case', ['get', 'selected'], 16, 12]),
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': '#111827' },
    },
    {
      id: 'trace-marks',
      type: 'symbol',
      source: SRC.traceMarks,
      layout: { 'icon-image': expr(['get', 'icon']), 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    },
    {
      id: 'route-pois',
      type: 'symbol',
      source: SRC.pois,
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-size': expr(['case', ['==', ['get', 'selected'], 1], 1.2, 1]),
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        ...poiLabel(12),
      },
      paint: textPaint(p),
    },
    {
      id: POI_RESULTS_LAYER,
      type: 'symbol',
      source: SRC.poiResults,
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-size': expr(['case', ['==', ['get', 'selected'], 1], 1.1, 0.8]),
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-field': expr(['format', ['coalesce', ['get', 'label'], ''], {}, ['coalesce', ['get', 'sub'], ''], { 'font-scale': 0.8 }]),
        'text-font': FONT_BOLD,
        'text-size': 12,
        'text-offset': [0, 0.25],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
      },
      paint: textPaint(p),
    },
    {
      id: 'quick-dest',
      type: 'symbol',
      source: SRC.quickDest,
      layout: { 'icon-image': expr(['get', 'icon']), 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    },
  ];
}

export const POSITION_LAYER_IDS = ['pos-accuracy-fill', 'pos-accuracy-line', 'pos-dot-halo', 'pos-dot', 'pos-heading', 'pos-vehicle'] as const;

// Repères touchables, mesure sur la carte et point cherché par coordonnées : au-dessus des parcours, sous la position GPS.
export const MARK_LAYER = 'marks';

function toolLayers(p: Palette): LayerSpecification[] {
  const kind = (k: string) => filter(['==', ['get', 'k'], k]);
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return [
    { id: 'trip-line-casing', type: 'line', source: SRC.trip, filter: kind('line'), layout: round, paint: { 'line-color': '#ffffff', 'line-width': zoomInterp([[5, 6], [12, 10], [17, 13]]), 'line-opacity': 0.95 } },
    { id: 'trip-line', type: 'line', source: SRC.trip, filter: kind('line'), layout: round, paint: { 'line-color': expr(['get', 'color']), 'line-width': zoomInterp([[5, 3.5], [12, 6], [17, 8]]) } },
    {
      id: 'trip-arrows',
      type: 'symbol',
      source: SRC.trip,
      filter: kind('line'),
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 130,
        'icon-image': 'route-chevron',
        'icon-size': 0.7,
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: 'trip-labels',
      type: 'symbol',
      source: SRC.trip,
      filter: kind('label'),
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-size': 0.8,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-field': expr(['get', 'label']),
        'text-font': FONT_BOLD,
        'text-size': 13,
        'text-anchor': 'left',
        'text-offset': [1.4, 0],
        'text-optional': true,
      },
      paint: { ...textPaint(p), 'text-halo-width': 2 },
    },
    {
      id: 'trip-pois',
      type: 'symbol',
      source: SRC.trip,
      filter: kind('poi'),
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-size': 0.85,
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        ...poiLabel(11),
      },
      paint: textPaint(p),
    },
    {
      id: MARK_LAYER,
      type: 'symbol',
      source: SRC.marks,
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-size': expr(['case', ['==', ['get', 'selected'], 1], 0.95, 0.75]),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-field': expr(['get', 'label']),
        'text-font': FONT_REGULAR,
        'text-size': 11,
        'text-offset': [0, 1.5],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-optional': true,
      },
      paint: textPaint(p),
    },
    { id: 'tools-line-casing', type: 'line', source: SRC.tools, filter: kind('line'), layout: round, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } },
    { id: 'tools-line', type: 'line', source: SRC.tools, filter: kind('line'), layout: round, paint: { 'line-color': '#2563eb', 'line-width': 3.5 } },
    {
      id: 'tools-points',
      type: 'circle',
      source: SRC.tools,
      filter: kind('point'),
      paint: { 'circle-radius': 6, 'circle-color': '#2563eb', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 },
    },
    {
      id: 'tools-labels',
      type: 'symbol',
      source: SRC.tools,
      filter: kind('point'),
      layout: {
        'text-field': expr(['get', 'label']),
        'text-font': FONT_BOLD,
        'text-size': 12,
        'text-offset': [0, -1.1],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
        'text-optional': true,
      },
      paint: textPaint(p),
    },
    {
      id: 'tools-target',
      type: 'symbol',
      source: SRC.tools,
      filter: kind('target'),
      layout: {
        'icon-image': expr(['get', 'icon']),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-field': expr(['get', 'label']),
        'text-font': FONT_BOLD,
        'text-size': 12,
        'text-offset': [0, 1.6],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-optional': true,
      },
      paint: textPaint(p),
    },
  ];
}

function positionLayers(p: Palette): LayerSpecification[] {
  const accuracy = filter(['==', ['get', 'kind'], 'accuracy']);
  // Sans véhicule actif, la position est un point avec une flèche de cap ; sinon, l'image du véhicule.
  const dot = filter(['all', ['==', ['get', 'kind'], 'position'], ['!=', ['get', 'hasVehicle'], true]]);
  return [
    { id: 'pos-accuracy-fill', type: 'fill', source: SRC.position, filter: accuracy, paint: { 'fill-color': p.position, 'fill-opacity': 0.15 } },
    {
      id: 'pos-accuracy-line',
      type: 'line',
      source: SRC.position,
      filter: accuracy,
      paint: { 'line-color': p.position, 'line-opacity': 0.5, 'line-width': 1 },
    },
    {
      id: 'pos-dot-halo',
      type: 'circle',
      source: SRC.position,
      filter: dot,
      paint: { 'circle-color': p.positionHalo, 'circle-radius': 11 },
    },
    {
      id: 'pos-dot',
      type: 'circle',
      source: SRC.position,
      filter: dot,
      paint: { 'circle-color': p.position, 'circle-radius': 7.5 },
    },
    {
      id: 'pos-heading',
      type: 'symbol',
      source: SRC.position,
      filter: filter(['all', ['==', ['get', 'kind'], 'position'], ['!=', ['get', 'hasVehicle'], true], ['==', ['get', 'hasHeading'], true]]),
      layout: {
        'icon-image': 'heading-arrow',
        'icon-rotate': expr(['get', 'heading']),
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: 'pos-vehicle',
      type: 'symbol',
      source: SRC.position,
      filter: filter(['all', ['==', ['get', 'kind'], 'position'], ['==', ['get', 'hasVehicle'], true]]),
      layout: {
        'icon-image': expr(['get', 'vehicle']),
        'icon-size': 0.75,
        'icon-rotate': expr(['get', 'heading']),
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
  ];
}

// Routes et chemins du fond de carte : atténués pendant la navigation, les libellés et le reste ne changent pas.
const DIMMED = /^(vec-(road|service|track|path)(-casing)?|tracks-(unpaved|track-casing|track|path|restricted))$/;
const DIM_OPACITY = 0.35;

function withDim(layer: LayerSpecification, dim: boolean): LayerSpecification {
  if (layer.type !== 'line' || !DIMMED.test(layer.id)) return layer;
  const current = (layer.paint as Record<string, unknown> | undefined)?.['line-opacity'];
  const base = typeof current === 'number' ? current : 1;
  return { ...layer, paint: { ...layer.paint, 'line-opacity': dim ? base * DIM_OPACITY : base } } as LayerSpecification;
}

// Ordre = ordre d'empilement : fonds, relief, pistes, itinéraires balisés, parcours, puis position GPS.
export function buildLayers(state: MapState): LayerSpecification[] {
  const p = PALETTES[state.theme];
  const layers = [
    ...rasterBases(p),
    ...vectorBase(p),
    ...reliefOverlays(p),
    ...trackOverlay(p),
    ...restrictedOverlay(p, state.restrictedMode ?? 'motor'),
    ...marked(p),
    ...buildings3d(p, state.view3d === true),
    ...routeLayers(p),
    ...flyoverLine(p),
    ...trackLayers(p),
    ...toolLayers(p),
    ...flyoverSymbols(),
    ...positionLayers(p),
  ].map((layer) => withDim(layer, state.dim === true));
  return layers.map((layer) => {
    const g = groupOf(layer);
    if (!g) return layer;
    const visibility = isGroupVisible(g, state) ? 'visible' : 'none';
    return { ...layer, layout: { ...layer.layout, visibility } } as LayerSpecification;
  });
}
