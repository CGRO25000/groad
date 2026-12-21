import { CloudDownload, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { simplifyLine } from '@/features/navigation/path';
import { formatBytes, formatDate } from '@/lib/format';
import type { LngLat } from '@/lib/geo';
import { planCorridor } from './plan';
import { useOfflineStore } from './offlineStore';

interface Props {
  kind: 'route' | 'track';
  id: string;
  name: string;
  // Tracé du parcours ; la carte est téléchargée dans un couloir autour de lui.
  line: LngLat[];
}

const PLACEHOLDER = 'https://tiles.openfreemap.org/planet/version/{z}/{x}/{y}.pbf';
const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';

// Téléchargement de la carte (fond vectoriel, relief) le long d'un parcours, pour naviguer sans connexion.
export function OfflineSection({ kind, id, name, line }: Props) {
  const online = useOnlineStatus();
  const area = useOfflineStore((s) => s.areas[id]);
  const loaded = useOfflineStore((s) => s.loaded);
  const job = useOfflineStore((s) => (s.job?.ownerId === id ? s.job : null));
  const busyElsewhere = useOfflineStore((s) => s.job !== null && s.job.ownerId !== id);
  const error = useOfflineStore((s) => s.error);
  const [relief, setRelief] = useState(true);

  useEffect(() => {
    if (!loaded) void useOfflineStore.getState().load();
  }, [loaded]);

  const simplified = useMemo(() => (line.length > 2000 ? simplifyLine(line, 60) : line), [line]);
  const plan = useMemo(() => (simplified.length >= 2 ? planCorridor(simplified, PLACEHOLDER, relief) : null), [simplified, relief]);
  const store = useOfflineStore.getState;

  if (!plan) return null;
  const progress = job?.progress;
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  const start = () => void store().download({ kind, id, name, line: simplified, relief });

  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm">
      {area && !job && (
        <p>
          <strong>Carte disponible hors ligne</strong> · {area.tiles} tuiles · ≈ {formatBytes(area.bytes)} · téléchargée le {formatDate(area.at)}
          {area.missing > 0 && <span className="text-danger"> · incomplète ({area.missing} tuiles manquantes)</span>}
        </p>
      )}

      {job ? (
        <div className="space-y-2">
          <div
            role="progressbar"
            aria-label="Téléchargement de la carte"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-surface"
          >
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-muted tabular-nums">
              {job.phase === 'planning' ? 'Préparation…' : `${percent} % · ${progress?.done ?? 0}/${progress?.total ?? 0} tuiles · ${formatBytes(progress?.bytes ?? 0)}`}
            </p>
            <button type="button" onClick={() => store().cancel()} className={`${BUTTON} bg-surface`}>
              <X className="size-4" aria-hidden="true" />
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <>
          {!area && (
            <p className="text-muted">
              Télécharge le fond de carte{relief ? ' et le relief' : ''} le long du parcours pour naviguer sans Internet : ≈ {plan.vector + plan.relief} tuiles, ≈{' '}
              {formatBytes(plan.estimateBytes)}.
            </p>
          )}
          {plan.tooLarge && <p className="text-danger">Parcours trop étendu pour un seul téléchargement : découpez-le en plusieurs parcours.</p>}
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={relief} onChange={(e) => setRelief(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
            <span>Inclure le relief (ombrage, courbes de niveau, 3D)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={start} disabled={!online || busyElsewhere || plan.tooLarge} className={`${BUTTON} bg-accent text-accent-fg`}>
              <CloudDownload className="size-4" aria-hidden="true" />
              {area ? 'Mettre à jour la carte' : 'Télécharger la carte'}
            </button>
            {area && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Supprimer la carte téléchargée de ce parcours ?')) void store().remove(id);
                }}
                className={`${BUTTON} bg-surface`}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Supprimer
              </button>
            )}
          </div>
          {!online && <p className="text-xs text-danger">Hors ligne : le téléchargement demande Internet.</p>}
          {busyElsewhere && <p className="text-xs text-muted">Un autre téléchargement est en cours.</p>}
        </>
      )}

      {error && !job && (
        <p className="text-danger" role="alert">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">
        Hors ligne, la navigation, la carte téléchargée et la recherche de lieux dans la zone fonctionnent. Le calcul d'itinéraire, la recherche d'adresse, l'analyse OpenStreetMap et les fonds raster (OSM, topo, satellite) demandent Internet.
      </p>
    </div>
  );
}
