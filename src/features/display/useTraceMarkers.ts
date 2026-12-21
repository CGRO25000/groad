import type { Feature, Point } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { FINISH_SYMBOL, identityOf, symbolKey, symbolPath, type Identity } from '@/features/identity/identity';
import { loadLogo } from '@/features/identity/logo';
import { EMPTY, pointFeature, setData } from '@/features/map/geojson';
import { ensureBadge, type BadgeContent } from '@/features/map/mapImages';
import { SRC } from '@/features/map/style/sources';
import { useNavStore } from '@/features/navigation/navStore';
import { trackLines } from '@/features/recording/stats';
import { useTracksStore } from '@/features/recording/tracksStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { routePath } from '@/features/routing/path';
import type { LngLat } from '@/lib/geo';
import { useDisplayStore } from './displayStore';

interface Target {
  id: string;
  identity: Identity;
  coords: LngLat[];
}

// Départ (pastille de la couleur et du symbole du parcours) et arrivée (drapeau) du parcours affiché.
export function useTraceMarkers(map: MapLibreMap | null, ready: boolean) {
  const shown = useDisplayStore((s) => s.shown);
  const routes = useRoutesStore((s) => s.routes);
  const tracks = useTracksStore((s) => s.tracks);
  const editing = useEditorStore((s) => (s.active ? s.routeId : null));
  const navigating = useNavStore((s) => s.source?.id ?? null);

  useEffect(() => {
    if (!map || !ready) return;

    let target: Target | null = null;
    if (shown?.kind === 'route') {
      const route = routes.find((r) => r.id === shown.id);
      if (route) target = { id: route.id, identity: identityOf(route), coords: routePath(route) };
    } else if (shown?.kind === 'track') {
      const track = tracks.find((t) => t.id === shown.id);
      if (track) target = { id: track.id, identity: identityOf(track), coords: trackLines(track.points, track.breaks).flat() };
    }

    if (!target || target.id === editing || target.id === navigating || target.coords.length < 2) {
      setData(map, SRC.traceMarks, EMPTY);
      return;
    }

    const { color } = target.identity;
    const first = target.coords[0];
    const last = target.coords[target.coords.length - 1];
    const identity = target.identity;
    let cancelled = false;

    void (async () => {
      let content: BadgeContent = { path: symbolPath(identity.symbol) };
      if (identity.logo) {
        // Un logo illisible retombe sur le symbole prédéfini.
        content = await loadLogo(identity.logo).then((image) => ({ image }), () => content);
      } else if (identity.glyph) {
        content = { glyph: identity.glyph };
      }
      if (cancelled) return;
      const key = 'path' in content ? identity.symbol : symbolKey(identity);
      const features: Feature<Point>[] = [pointFeature(first, { icon: ensureBadge(map, color, key, content) })];
      // Sur une boucle, le départ et l'arrivée sont au même endroit.
      if (last[0] !== first[0] || last[1] !== first[1]) {
        features.push(pointFeature(last, { icon: ensureBadge(map, color, FINISH_SYMBOL.id, { path: FINISH_SYMBOL.path }) }));
      }
      setData(map, SRC.traceMarks, { type: 'FeatureCollection', features });
    })();

    return () => {
      cancelled = true;
    };
  }, [map, ready, shown, routes, tracks, editing, navigating]);
}
