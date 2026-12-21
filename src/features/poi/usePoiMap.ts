import type { Feature, Point } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { useDisplayStore } from '@/features/display/displayStore';
import { pointFeature, setData } from '@/features/map/geojson';
import { ensurePin } from '@/features/map/mapImages';
import { SRC } from '@/features/map/style/sources';
import { POI_LAYER, POI_RESULTS_LAYER } from '@/features/map/style/layers';
import { useNavStore } from '@/features/navigation/navStore';
import { useMeasureStore } from '@/features/measure/measureStore';
import { usePhotosStore } from '@/features/photos/photosStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { poiCaption, POI_INFO, type Poi, type PoiKind } from './poi';
import { usePoiMapStore } from './poiMapStore';
import { usePoiStore } from './poiStore';

const icon = (map: MapLibreMap, kind: PoiKind) => ensurePin(map, POI_INFO[kind].color, kind, { glyph: POI_INFO[kind].glyph });

// Propriétés d'un lieu enregistré : sa goutte et son texte (nom, puis catégorie).
const props = (map: MapLibreMap, poi: Poi, routeId: string, selected: boolean) => ({ icon: icon(map, poi.kind), ...poiCaption(poi.kind, poi.name), poiId: poi.id, routeId, selected: selected ? 1 : 0 });

// Points d'intérêt du parcours affiché, suivi ou en cours d'édition ; et pose d'un nouveau point en touchant la carte.
export function usePoiMap(map: MapLibreMap | null, ready: boolean) {
  const routes = useRoutesStore((s) => s.routes);
  const shown = useDisplayStore((s) => (s.shown?.kind === 'route' ? s.shown.id : null));
  const shownAny = useDisplayStore((s) => s.shown?.id ?? null);
  const navigated = useNavStore((s) => (s.source?.kind === 'route' ? s.source.id : null));
  const navigatedAny = useNavStore((s) => s.source?.id ?? null);
  const photos = usePhotosStore((s) => s.byOwner);
  const editing = useEditorStore((s) => (s.active ? s.routeId : null));
  const editorActive = useEditorStore((s) => s.active);
  const editorPois = useEditorStore((s) => s.pois);
  const draft = usePoiStore((s) => s.draft);
  const placingFor = usePoiStore((s) => s.placingFor);
  const results = usePoiMapStore((s) => s.results);
  const focus = usePoiMapStore((s) => s.focus);

  // Les photos du parcours affiché, suivi ou édité sont lues d'IndexedDB à la demande.
  useEffect(() => {
    for (const id of new Set([shownAny, navigatedAny, editing])) {
      if (id && !(id in usePhotosStore.getState().byOwner)) void usePhotosStore.getState().load(id);
    }
  }, [shownAny, navigatedAny, editing]);

  useEffect(() => {
    if (!map || !ready) return;
    const ids = new Set([shown, navigated].filter((id): id is string => id !== null));
    // Pendant l'édition, ce sont les points de l'éditeur (pas encore enregistrés) qui s'affichent.
    if (!editorActive && editing) ids.add(editing);
    const features: Feature<Point>[] = routes
      .filter((r) => ids.has(r.id) && !(editorActive && r.id === editing))
      .flatMap((r) => (r.pois ?? []).map((poi) => ({ poi, routeId: r.id })))
      .map(({ poi, routeId }) => pointFeature(poi.lngLat, props(map, poi, routeId, focus?.origin === 'saved' && focus.poi.id === poi.id)));
    if (editorActive) {
      for (const poi of editorPois) features.push(pointFeature(poi.lngLat, props(map, poi, '', focus?.origin === 'saved' && focus.poi.id === poi.id)));
    }
    // Photos situées (prises avec le GPS) du parcours affiché, suivi ou édité.
    for (const id of new Set([shownAny, navigatedAny, editing])) {
      for (const photo of id ? (photos[id] ?? []) : []) {
        if (photo.lngLat) features.push(pointFeature(photo.lngLat, { icon: ensurePin(map, '#0f172a', 'photo', { glyph: '📷' }), name: photo.caption ?? '', sub: '', selected: 0 }));
      }
    }
    // Point en cours de pose, pas encore enregistré.
    if (draft) features.push(pointFeature(draft.lngLat, { icon: icon(map, 'other'), name: '', sub: '', selected: 0 }));
    // Un point retiré (par la liste ou la fiche) ne doit pas rester sélectionné.
    if (focus?.origin === 'saved' && !features.some((f) => f.properties?.poiId === focus.poi.id)) usePoiMapStore.getState().setFocus(null);
    setData(map, SRC.pois, { type: 'FeatureCollection', features });
  }, [map, ready, routes, shown, navigated, shownAny, navigatedAny, photos, editing, editorActive, editorPois, draft, focus]);

  // Résultats de la recherche : le symbole de leur catégorie, le lieu touché en plus grand et nommé.
  useEffect(() => {
    if (!map || !ready) return;
    const selected = focus?.origin === 'result' ? focus.id : null;
    setData(map, SRC.poiResults, {
      type: 'FeatureCollection',
      features: results.map((r) => {
        const on = r.id === selected;
        const caption = on ? poiCaption(r.kind, r.name) : { name: '', sub: '' };
        return pointFeature(r.lngLat, { icon: icon(map, r.kind), id: r.id, selected: on ? 1 : 0, label: caption.name, sub: caption.sub });
      }),
    });
  }, [map, ready, results, focus]);

  // Toucher un symbole l'ouvre dans la fiche du lieu (ajout ou retrait) ; ignoré pendant la pose d'un point ou le choix d'une destination.
  useEffect(() => {
    if (!map || !ready) return;
    const busy = () => usePoiStore.getState().placingFor !== null || useMeasureStore.getState().active || (useQuickNavStore.getState().active && useQuickNavStore.getState().picking);
    const onResult = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      const id = e.features?.[0]?.properties.id;
      if (typeof id === 'string' && !busy()) usePoiMapStore.getState().setFocus({ origin: 'result', id });
    };
    const onSaved = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      const props = e.features?.[0]?.properties;
      if (!props || typeof props.poiId !== 'string' || busy()) return;
      const routeId = typeof props.routeId === 'string' && props.routeId ? props.routeId : null;
      const list = routeId ? useRoutesStore.getState().routes.find((r) => r.id === routeId)?.pois : useEditorStore.getState().pois;
      const poi = list?.find((p) => p.id === props.poiId);
      if (poi) usePoiMapStore.getState().setFocus({ origin: 'saved', poi, routeId });
    };
    const pointer = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const reset = () => {
      map.getCanvas().style.cursor = '';
    };
    map.on('click', POI_RESULTS_LAYER, onResult);
    map.on('click', POI_LAYER, onSaved);
    for (const layer of [POI_RESULTS_LAYER, POI_LAYER]) {
      map.on('mouseenter', layer, pointer);
      map.on('mouseleave', layer, reset);
    }
    return () => {
      map.off('click', POI_RESULTS_LAYER, onResult);
      map.off('click', POI_LAYER, onSaved);
      for (const layer of [POI_RESULTS_LAYER, POI_LAYER]) {
        map.off('mouseenter', layer, pointer);
        map.off('mouseleave', layer, reset);
      }
    };
  }, [map, ready]);

  useEffect(() => {
    if (!map || !ready || !placingFor) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (e: { lngLat: { lng: number; lat: number } }) =>
      usePoiStore.getState().setDraft({ routeId: placingFor, lngLat: [e.lngLat.lng, e.lngLat.lat] });
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      canvas.style.cursor = '';
    };
  }, [map, ready, placingFor]);
}
