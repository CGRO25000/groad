import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { useDisplayStore } from '@/features/display/displayStore';
import { identityOf } from '@/features/identity/identity';
import { EMPTY, multiLineFeature, setData } from '@/features/map/geojson';
import { SRC } from '@/features/map/style/sources';
import { useNavStore } from '@/features/navigation/navStore';
import { useRecorderStore } from './recorderStore';
import { trackLines } from './stats';
import { useTracksStore } from './tracksStore';

// Le tracé en cours d'enregistrement est redessiné au plus toutes les 1,5 s : une trace longue compte des milliers de points.
const LIVE_REFRESH_MS = 1500;

// Alimente les couches des traces enregistrées (en cours et sauvegardées).
export function useTrackMap(map: MapLibreMap | null, ready: boolean) {
  const status = useRecorderStore((s) => s.status);
  const tracks = useTracksStore((s) => s.tracks);
  const shown = useDisplayStore((s) => (s.shown?.kind === 'track' ? s.shown.id : null));
  const navigated = useNavStore((s) => (s.source?.kind === 'track' ? s.source.id : null));

  useEffect(() => {
    if (!map || !ready) return;
    if (status !== 'recording' && status !== 'paused') {
      setData(map, SRC.recLive, EMPTY);
      return;
    }

    let drawn = -1;
    const draw = () => {
      const s = useRecorderStore.getState();
      if (s.count === drawn) return;
      drawn = s.count;
      setData(map, SRC.recLive, { type: 'FeatureCollection', features: [multiLineFeature(trackLines(s.points, s.breaks))] });
    };
    draw();
    const timer = setInterval(draw, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [map, ready, status]);

  useEffect(() => {
    if (!map || !ready) return;
    const visible = tracks.filter((t) => t.id === shown && t.id !== navigated);
    setData(map, SRC.tracksSaved, {
      type: 'FeatureCollection',
      features: visible.map((t) =>
        multiLineFeature(trackLines(t.points, t.breaks), { id: t.id, name: t.name, color: identityOf(t).color }),
      ),
    });
  }, [map, ready, tracks, shown, navigated]);
}
