import type { Feature, LineString } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { EMPTY, lineFeature, pointFeature, setData } from '@/features/map/geojson';
import { SRC } from '@/features/map/style/sources';
import { splitBySurface } from '@/features/routing/surfaceLines';
import { useNavStore } from './navStore';

// Dessine le parcours suivi, coloré par type de voie, avec la partie déjà faite en gris par-dessus ; marque la prochaine indication.
export function useNavMap(map: MapLibreMap | null, ready: boolean) {
  const status = useNavStore((s) => s.status);
  const path = useNavStore((s) => s.path);
  const progress = useNavStore((s) => s.progress);
  const instructions = useNavStore((s) => s.instructions);
  const nextIndex = useNavStore((s) => s.nextIndex);
  const active = status !== 'idle' && path !== null;

  useEffect(() => {
    if (!map || !ready) return;
    const features: Feature<LineString>[] = active
      ? splitBySurface(path.coords, path.surface).map((piece) => lineFeature(piece.coords, { kind: piece.kind }))
      : [];
    setData(map, SRC.navLine, { type: 'FeatureCollection', features });
  }, [map, ready, active, path]);

  useEffect(() => {
    if (!map || !ready) return;
    const done = active && progress ? [...path.coords.slice(0, progress.segment + 1), progress.snapped] : [];
    setData(
      map,
      SRC.navDone,
      done.length >= 2 ? { type: 'FeatureCollection', features: [lineFeature(done)] } : EMPTY,
    );

    const next = instructions[nextIndex];
    setData(
      map,
      SRC.navNext,
      status === 'running' && next && next.kind !== 'start'
        ? { type: 'FeatureCollection', features: [pointFeature(next.lngLat)] }
        : EMPTY,
    );
  }, [map, ready, active, path, status, progress, instructions, nextIndex]);
}
