import type { Map as MapLibreMap, MapLayerMouseEvent, MapLayerTouchEvent, MapMouseEvent, MapTouchEvent } from 'maplibre-gl';
import { useEffect } from 'react';
import { useDisplayStore } from '@/features/display/displayStore';
import { EMPTY, lineFeature as line, pointFeature as point, setData } from '@/features/map/geojson';
import { POI_LAYER, POI_RESULTS_LAYER, ROUTE_LAYER } from '@/features/map/style/layers';
import { SRC } from '@/features/map/style/sources';
import { useNavStore } from '@/features/navigation/navStore';
import { insertionIndexAt, pathMidpoints } from '@/features/routing/path';
import { routePieces, splitBySurface, splitTotalM } from '@/features/routing/surfaceLines';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import type { LngLat } from '@/lib/geo';
import { useEditorStore } from './editorStore';
import { useRoutesStore } from './routesStore';

type LayerPointerEvent = MapLayerMouseEvent | MapLayerTouchEvent;
type PointerMoveEvent = MapMouseEvent | MapTouchEvent;

const DRAG_THRESHOLD_PX = 5;
// Appui prolongé sur le tracé pour en saisir un point : un simple glissé continue de déplacer la carte.
const LONG_PRESS_MS = 350;
const LONG_PRESS_SLOP_PX = 8;

// Alimente les couches de parcours (en cours d'édition et enregistrés) et gère l'édition à la souris ou au doigt.
export function useRouteMap(map: MapLibreMap | null, ready: boolean) {
  const active = useEditorStore((s) => s.active);
  const editingId = useEditorStore((s) => s.routeId);
  const points = useEditorStore((s) => s.points);
  const closed = useEditorStore((s) => s.closed);
  const pendingEnd = useEditorStore((s) => s.pendingEnd);
  const path = useEditorStore((s) => s.path);
  const selected = useEditorStore((s) => s.selected);
  const cursor = useEditorStore((s) => s.cursor);
  const routes = useRoutesStore((s) => s.routes);
  const shown = useDisplayStore((s) => (s.shown?.kind === 'route' ? s.shown.id : null));
  const navigated = useNavStore((s) => (s.source?.kind === 'route' ? s.source.id : null));
  const quick = useQuickNavStore((s) => (s.active ? s.route : null));

  useEffect(() => {
    if (!map || !ready) return;
    const last = points.length - 1;
    setData(
      map,
      SRC.routeLine,
      active
        ? {
            type: 'FeatureCollection',
            features: path.segments.flatMap((s) =>
              s.state === 'routed'
                ? splitBySurface(s.coords, s.surface ?? [], splitTotalM(s.split)).map((piece) => line(piece.coords, { kind: piece.kind }))
                : [line(s.coords, { dashed: true })],
            ),
          }
        : EMPTY,
    );
    setData(
      map,
      SRC.routePoints,
      active
        ? {
            type: 'FeatureCollection',
            features: [
              ...points.map((p, idx) =>
                point(p, { idx, role: idx === 0 ? 'start' : idx === last && !closed ? 'end' : 'via', selected: idx === selected }),
              ),
              // Arrivée choisie par adresse avant le départ : repère non modifiable (idx négatif).
              ...(pendingEnd && points.length === 0 ? [point(pendingEnd, { idx: -1, role: 'end', selected: false })] : []),
            ],
          }
        : EMPTY,
    );
    setData(
      map,
      SRC.routeMid,
      active
        ? { type: 'FeatureCollection', features: pathMidpoints(path.segments).map((m) => point(m.lngLat, { index: m.index })) }
        : EMPTY,
    );
  }, [map, ready, active, points, closed, pendingEnd, path, selected]);

  useEffect(() => {
    if (!map || !ready) return;
    setData(map, SRC.cursor, cursor ? { type: 'FeatureCollection', features: [point(cursor, {})] } : EMPTY);
  }, [map, ready, cursor]);

  useEffect(() => {
    if (!map || !ready) return;
    const visible = routes.filter((r) => r.id === shown && !(active && r.id === editingId) && r.id !== navigated);
    // L'itinéraire de « Naviguer » s'affiche en aperçu avant d'être suivi.
    if (quick) visible.push(quick);
    setData(map, SRC.routesSaved, {
      type: 'FeatureCollection',
      features: visible.flatMap((r) => routePieces(r).map((piece) => line(piece.coords, { id: r.id, name: r.name, kind: piece.kind }))),
    });
  }, [map, ready, routes, shown, active, editingId, navigated, quick]);

  useEffect(() => {
    if (!map || !ready || !active) return;

    const store = useEditorStore.getState;
    const canvas = map.getCanvas();
    const toLngLat = (e: { lngLat: { lng: number; lat: number } }): LngLat => [e.lngLat.lng, e.lngLat.lat];

    let drag: { index: number; start: { x: number; y: number }; moved: boolean; inserted: boolean } | null = null;
    // Après un appui prolongé, le relâchement ne doit pas poser un point en plus.
    let suppressClickUntil = 0;
    let panLocked = false;
    let press: { timer: number; start: { x: number; y: number } } | null = null;

    const canAdd = () => useSettingsStore.getState().tapAddsPoints || store().points.length < 2;

    const onMove = (e: PointerMoveEvent) => {
      if (!drag) return;
      if (!drag.moved) {
        if (Math.hypot(e.point.x - drag.start.x, e.point.y - drag.start.y) < DRAG_THRESHOLD_PX) return;
        drag.moved = true;
        store().beginMove();
      }
      store().movePoint(drag.index, toLngLat(e));
    };

    const onUp = () => {
      map.off('mousemove', onMove);
      map.off('touchmove', onMove);
      map.off('mouseup', onUp);
      map.off('touchend', onUp);
      if (panLocked) {
        map.dragPan.enable();
        panLocked = false;
      }
      const finished = drag;
      drag = null;
      if (finished && !finished.moved && !finished.inserted) {
        store().select(store().selected === finished.index ? null : finished.index);
      }
    };

    const beginDrag = (index: number, start: { x: number; y: number }, inserted: boolean) => {
      drag = { index, start, moved: inserted, inserted };
      map.on('mousemove', onMove);
      map.on('touchmove', onMove);
      map.on('mouseup', onUp);
      map.on('touchend', onUp);
    };

    const onVertexDown = (e: LayerPointerEvent) => {
      if ('points' in e && e.points.length > 1) return;
      const feature = e.features?.[0];
      if (!feature) return;
      const index = Number(feature.properties.idx);
      if (index < 0) return;
      e.preventDefault();
      beginDrag(index, e.point, false);
    };

    // Toucher un point milieu crée un sommet, que l'on peut aussitôt faire glisser.
    const onMidDown = (e: LayerPointerEvent) => {
      if ('points' in e && e.points.length > 1) return;
      const feature = e.features?.[0];
      if (!feature) return;
      e.preventDefault();
      const index = Number(feature.properties.index);
      store().insertPoint(index, toLngLat(e));
      beginDrag(index, e.point, true);
    };

    const onClick = (e: MapMouseEvent) => {
      if (Date.now() < suppressClickUntil) return;
      if (map.queryRenderedFeatures(e.point, { layers: [ROUTE_LAYER.pointsHit, ROUTE_LAYER.midHit] }).length > 0) return;
      // Toucher le symbole d'un lieu l'ouvre : cela ne pose pas de point.
      if (map.queryRenderedFeatures(e.point, { layers: [POI_LAYER, POI_RESULTS_LAYER] }).length > 0) return;
      if (!canAdd()) return;
      store().addPoint(toLngLat(e));
    };

    const cancelPress = () => {
      if (!press) return;
      window.clearTimeout(press.timer);
      press = null;
      map.off('mousemove', onPressMove);
      map.off('touchmove', onPressMove);
      map.off('mouseup', cancelPress);
      map.off('touchend', cancelPress);
      map.off('touchcancel', cancelPress);
    };

    function onPressMove(e: PointerMoveEvent) {
      if (press && Math.hypot(e.point.x - press.start.x, e.point.y - press.start.y) > LONG_PRESS_SLOP_PX) cancelPress();
    }

    // Appui prolongé sur le tracé : un point est créé à cet endroit et suit le doigt, le tracé se recalcule au relâchement.
    const onLineDown = (e: LayerPointerEvent) => {
      if ('points' in e && e.points.length > 1) return;
      if (map.queryRenderedFeatures(e.point, { layers: [ROUTE_LAYER.pointsHit, ROUTE_LAYER.midHit] }).length > 0) return;
      cancelPress();
      const origin = { x: e.point.x, y: e.point.y };
      const lngLat = toLngLat(e);
      const timer = window.setTimeout(() => {
        cancelPress();
        const index = insertionIndexAt(store().path.segments, lngLat);
        if (index < 0) return;
        suppressClickUntil = Date.now() + 600;
        navigator.vibrate?.(25);
        store().insertPoint(index, lngLat);
        map.dragPan.disable();
        panLocked = true;
        beginDrag(index, origin, true);
      }, LONG_PRESS_MS);
      press = { timer, start: origin };
      map.on('mousemove', onPressMove);
      map.on('touchmove', onPressMove);
      map.on('mouseup', cancelPress);
      map.on('touchend', cancelPress);
      map.on('touchcancel', cancelPress);
    };

    const hover = () => {
      canvas.style.cursor = 'grab';
    };
    const unhover = () => {
      canvas.style.cursor = canAdd() ? 'crosshair' : '';
    };

    unhover();
    map.doubleClickZoom.disable();
    map.on('click', onClick);
    for (const layer of [ROUTE_LAYER.pointsHit, ROUTE_LAYER.midHit]) {
      map.on('mouseenter', layer, hover);
      map.on('mouseleave', layer, unhover);
    }
    map.on('mousedown', ROUTE_LAYER.pointsHit, onVertexDown);
    map.on('touchstart', ROUTE_LAYER.pointsHit, onVertexDown);
    map.on('mousedown', ROUTE_LAYER.midHit, onMidDown);
    map.on('touchstart', ROUTE_LAYER.midHit, onMidDown);
    map.on('mousedown', ROUTE_LAYER.lineHit, onLineDown);
    map.on('touchstart', ROUTE_LAYER.lineHit, onLineDown);
    // Le curseur suit le réglage tant que l'éditeur est ouvert.
    const unsubscribeSettings = useSettingsStore.subscribe(unhover);

    return () => {
      unsubscribeSettings();
      cancelPress();
      map.off('click', onClick);
      for (const layer of [ROUTE_LAYER.pointsHit, ROUTE_LAYER.midHit]) {
        map.off('mouseenter', layer, hover);
        map.off('mouseleave', layer, unhover);
      }
      map.off('mousedown', ROUTE_LAYER.pointsHit, onVertexDown);
      map.off('touchstart', ROUTE_LAYER.pointsHit, onVertexDown);
      map.off('mousedown', ROUTE_LAYER.midHit, onMidDown);
      map.off('touchstart', ROUTE_LAYER.midHit, onMidDown);
      map.off('mousedown', ROUTE_LAYER.lineHit, onLineDown);
      map.off('touchstart', ROUTE_LAYER.lineHit, onLineDown);
      map.off('mousemove', onMove);
      map.off('touchmove', onMove);
      map.off('mouseup', onUp);
      map.off('touchend', onUp);
      if (panLocked) map.dragPan.enable();
      map.doubleClickZoom.enable();
      canvas.style.cursor = '';
    };
  }, [map, ready, active]);
}
