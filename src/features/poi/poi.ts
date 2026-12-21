import type { LngLat } from '@/lib/geo';

export const POI_KINDS = ['fuel', 'food', 'shop', 'water', 'camp', 'lodging', 'view', 'visit', 'parking', 'other'] as const;
export type PoiKind = (typeof POI_KINDS)[number];

interface KindInfo {
  label: string;
  // Emoji affiché dans le repère de la carte.
  glyph: string;
  color: string;
}

export const POI_INFO: Record<PoiKind, KindInfo> = {
  fuel: { label: 'Station-service', glyph: '⛽', color: '#dc2626' },
  food: { label: 'Restaurant, café', glyph: '🍴', color: '#ea580c' },
  shop: { label: 'Commerce, supermarché', glyph: '🛒', color: '#0891b2' },
  water: { label: "Point d'eau", glyph: '💧', color: '#2563eb' },
  camp: { label: 'Camping, bivouac', glyph: '⛺', color: '#16a34a' },
  lodging: { label: 'Hébergement', glyph: '🛏', color: '#7c3aed' },
  view: { label: 'Point de vue', glyph: '🔭', color: '#0d9488' },
  visit: { label: 'Lieu à visiter', glyph: '★', color: '#ca8a04' },
  parking: { label: 'Parking', glyph: 'P', color: '#475569' },
  other: { label: 'Autre', glyph: '•', color: '#64748b' },
};

// Point d'intérêt posé sur un parcours.
export interface Poi {
  id: string;
  kind: PoiKind;
  name: string;
  lngLat: LngLat;
  note?: string;
  // Ce qui se trouve le plus près d'après OpenStreetMap, relevé à la pose (ex. « Station Avia, à 80 m »).
  near?: string;
}

export const POI_NAME_MAX = 80;
export const POI_NOTE_MAX = 300;

// Texte sous un repère de la carte : le nom, puis la catégorie en dessous quand le nom ne la dit pas déjà (sub commence par un saut de ligne).
export function poiCaption(kind: PoiKind, name: string): { name: string; sub: string } {
  const label = POI_INFO[kind].label;
  const clean = name.trim();
  if (!clean) return { name: label, sub: '' };
  return { name: clean, sub: clean.toLowerCase() === label.toLowerCase() ? '' : `\n${label}` };
}

// Modifie la catégorie, le nom ou la note d'un point ; un nom vide ou une catégorie inconnue ne change rien, une note vide l'efface.
export function patchPoi(pois: Poi[], id: string, patch: Partial<Pick<Poi, 'kind' | 'name' | 'note'>>): Poi[] {
  return pois.map((poi) => {
    if (poi.id !== id) return poi;
    const next: Poi = { ...poi };
    if (patch.kind !== undefined && (POI_KINDS as readonly string[]).includes(patch.kind)) next.kind = patch.kind;
    const name = patch.name?.trim().slice(0, POI_NAME_MAX);
    if (name) next.name = name;
    if (patch.note !== undefined) {
      const note = patch.note.trim().slice(0, POI_NOTE_MAX);
      if (note) next.note = note;
      else delete next.note;
    }
    return next;
  });
}
