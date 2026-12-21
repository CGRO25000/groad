import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { addPoi, removePoi } from '@/features/poi/poiActions';
import { PoiFinder, POI_BUTTON } from '@/features/poi/PoiFinder';
import { useRoutesStore } from '@/features/routes/routesStore';
import type { LngLat } from '@/lib/geo';
import { detourVia } from './navController';
import { useNavStore } from './navStore';

// Recherche de lieux pendant la navigation : sur le reste du parcours ou autour de soi, ajout au parcours ou détour.
export function NavSearch({ onClose }: { onClose: () => void }) {
  const path = useNavStore((s) => s.path);
  const progress = useNavStore((s) => s.progress);
  const route = useNavStore((s) => s.route);
  const fix = useGpsStore((s) => s.fix);
  const saved = useRoutesStore((s) => (route ? s.routes.find((r) => r.id === route.id) : undefined));
  const [going, setGoing] = useState<string | null>(null);

  // Reste du parcours à partir de la position actuelle.
  const line = useMemo<LngLat[]>(() => {
    if (!path) return [];
    if (!progress) return path.coords;
    return [progress.snapped, ...path.coords.slice(progress.segment + 1)];
  }, [path, progress]);

  const around: LngLat | null = fix ? [fix.lng, fix.lat] : null;

  const go = async (id: string, lngLat: LngLat, name: string) => {
    setGoing(id);
    const error = await detourVia(lngLat, name);
    setGoing(null);
    if (error) useToastStore.getState().push({ kind: 'error', message: error });
    else onClose();
  };

  return (
    <PoiFinder
      line={line}
      known={saved?.pois ?? []}
      around={around}
      fromM={0}
      onAdd={saved ? (poi) => void addPoi(saved.id, poi) : undefined}
      onRemove={saved ? (id) => void removePoi(saved.id, id) : undefined}
      target={saved ? { routeId: saved.id } : undefined}
      renderExtra={(r) => (
        <button
          type="button"
          disabled={going !== null}
          onClick={() => void go(r.id, r.lngLat, r.name)}
          className={`${POI_BUTTON} shrink-0 bg-surface-2 disabled:opacity-50`}
        >
          {going === r.id ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : 'Y aller'}
        </button>
      )}
    />
  );
}
