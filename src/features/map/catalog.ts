export const BASE_IDS = ['vector', 'osm', 'topo', 'satellite'] as const;
export type BaseId = (typeof BASE_IDS)[number];

export const OVERLAY_IDS = ['tracks', 'restricted', 'hillshade', 'contours', 'hiking', 'mtb'] as const;
export type OverlayId = (typeof OVERLAY_IDS)[number];

export type OverlayState = Record<OverlayId, boolean>;

// Pour qui l'accès est signalé restreint : véhicule motorisé, vélo ou piéton.
export const RESTRICTED_MODES = ['motor', 'bike', 'foot'] as const;
export type RestrictedMode = (typeof RESTRICTED_MODES)[number];
export const DEFAULT_RESTRICTED_MODE: RestrictedMode = 'motor';
export const RESTRICTED_LABEL: Record<RestrictedMode, string> = { motor: 'Motorisé', bike: 'Vélo', foot: 'À pied' };

export const DEFAULT_BASE: BaseId = 'vector';
export const DEFAULT_OVERLAYS: OverlayState = {
  tracks: true,
  restricted: false,
  hillshade: false,
  contours: false,
  hiking: false,
  mtb: false,
};

export interface LayerMeta {
  label: string;
  description: string;
  note?: string;
}

export const BASE_META: Record<BaseId, LayerMeta> = {
  vector: {
    label: 'Vectorielle',
    description: 'OpenStreetMap, style off-road lisible',
  },
  osm: {
    label: 'OpenStreetMap',
    description: 'Carte standard',
  },
  topo: {
    label: 'Topographique',
    description: 'OpenTopoMap : relief et courbes de niveau',
  },
  satellite: {
    label: 'Satellite',
    description: 'Sentinel-2 (basse résolution)',
    note: 'Licence CC BY-NC-SA 4.0 : usage non commercial.',
  },
};

export const OVERLAY_META: Record<OverlayId, LayerMeta> = {
  tracks: {
    label: 'Pistes et chemins',
    description: 'Pistes, sentiers, routes non goudronnées, accès restreints',
  },
  restricted: {
    label: 'Accès restreint',
    description: 'Voies signalées fermées ou privées dans OpenStreetMap, en rouge',
    note: 'Indicatif : une voie absente de cette couche n\u2019est pas forcément ouverte.',
  },
  hillshade: {
    label: 'Relief ombré',
    description: 'Ombrage du terrain',
  },
  contours: {
    label: 'Courbes de niveau',
    description: 'Altitude en mètres, calculée depuis le modèle de terrain',
  },
  hiking: {
    label: 'Sentiers de randonnée',
    description: 'Itinéraires balisés (Waymarked Trails)',
  },
  mtb: {
    label: 'Itinéraires VTT',
    description: 'Itinéraires balisés (Waymarked Trails)',
  },
};
