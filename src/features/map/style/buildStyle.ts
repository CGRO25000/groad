import type { SkySpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Theme } from '@/features/settings/theme';
import { buildLayers, type MapState } from './layers';
import { PALETTES } from './palette';
import { buildSources, GLYPHS_URL } from './sources';

export type { MapState } from './layers';

// Ciel et brume de la vue 3D ; invisibles tant que la carte n'est pas inclinée.
export function skyFor(theme: Theme): SkySpecification {
  const p = PALETTES[theme];
  return {
    'sky-color': p.sky,
    'horizon-color': p.horizon,
    'fog-color': p.background,
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.4,
    'atmosphere-blend': 0.6,
  };
}

export function buildStyle(state: MapState, contourTilesUrl: string): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: buildSources(contourTilesUrl),
    sky: skyFor(state.theme),
    layers: buildLayers(state),
  };
}

// Met à jour visibilité et couleurs sans recharger le style (les données ajoutées par l'application restent intactes).
export function applyMapState(map: MapLibreMap, state: MapState): void {
  map.setSky(skyFor(state.theme));

  for (const layer of buildLayers(state)) {
    if (!map.getLayer(layer.id)) continue;

    const visibility = layer.layout?.visibility ?? 'visible';
    if ((map.getLayoutProperty(layer.id, 'visibility') ?? 'visible') !== visibility) {
      map.setLayoutProperty(layer.id, 'visibility', visibility);
    }

    // Le filtre de la couche « accès restreint » suit le mode choisi (motorisé, vélo, à pied).
    if (layer.id.startsWith('restricted-') && 'filter' in layer && JSON.stringify(map.getFilter(layer.id)) !== JSON.stringify(layer.filter)) {
      map.setFilter(layer.id, layer.filter as Parameters<MapLibreMap['setFilter']>[1]);
    }

    for (const [name, value] of Object.entries(layer.paint ?? {})) {
      const key = name as Parameters<MapLibreMap['setPaintProperty']>[1];
      if (JSON.stringify(map.getPaintProperty(layer.id, key)) !== JSON.stringify(value)) {
        map.setPaintProperty(layer.id, key, value);
      }
    }
  }
}
