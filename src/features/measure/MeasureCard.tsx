import { Ruler, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cardinal } from '@/lib/geo';
import { formatDistance, formatElevation } from '@/lib/format';
import { averageGradePct, cumulativeAt, directBearing, measureElevations, type ElevationSummary } from './measure';
import { useMeasureStore } from './measureStore';

type Elevation = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; summary: ElevationSummary };

const BUTTON =
  'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-lg leading-6 font-semibold tabular-nums">{value}</div>
      <div className="text-[10px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

const signed = (m: number) => `${m >= 0 ? '+' : '−'}${formatElevation(Math.abs(m))}`;

// Mesure entre des points posés sur la carte : distance, cap, altitudes et dénivelé (relief de la carte).
export function MeasureCard() {
  const points = useMeasureStore((s) => s.points);
  const [elevation, setElevation] = useState<Elevation>({ status: 'idle' });
  const distanceM = useMemo(() => cumulativeAt(points).at(-1) ?? 0, [points]);
  const bearing = directBearing(points);

  useEffect(() => {
    if (points.length < 2) {
      setElevation({ status: 'idle' });
      return;
    }
    setElevation({ status: 'loading' });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      measureElevations(points, controller.signal)
        .then((summary) => !controller.signal.aborted && setElevation(summary ? { status: 'ready', summary } : { status: 'idle' }))
        .catch(() => {
          if (!controller.signal.aborted) setElevation({ status: 'error' });
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [points]);

  const summary = elevation.status === 'ready' ? elevation.summary : null;
  const grade = summary ? averageGradePct(distanceM, summary.startM, summary.endM) : null;

  return (
    <section aria-label="Mesure sur la carte" className="pointer-events-auto w-full space-y-2 rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line backdrop-blur-md">
      <div className="flex items-center gap-2">
        <Ruler className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Mesure</h2>
        <button type="button" aria-label="Terminer la mesure" onClick={() => useMeasureStore.getState().stop()} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      {points.length < 2 ? (
        <p className="text-sm text-muted" role="status">
          {points.length === 0 ? 'Touchez la carte pour poser le point de départ (A), puis les suivants.' : 'Touchez un second point.'}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-x-2 gap-y-2" role="status">
          <Metric label={points.length > 2 ? 'Distance (cumulée)' : 'Distance'} value={formatDistance(distanceM)} />
          <Metric label="Cap A → B" value={bearing === null ? '—' : `${Math.round(bearing)}° ${cardinal(bearing)}`} />
          <Metric label="Pente moyenne" value={grade === null ? '—' : `${grade.toFixed(1).replace('.', ',')} %`} />
          <Metric label="Altitude A" value={summary ? formatElevation(summary.startM) : '…'} />
          <Metric label="Altitude fin" value={summary ? formatElevation(summary.endM) : '…'} />
          <Metric label="Écart" value={summary ? signed(summary.endM - summary.startM) : '…'} />
          <Metric label="Montée cumulée" value={summary ? `+${formatElevation(summary.ascentM)}` : '…'} />
          <Metric label="Descente cumulée" value={summary ? `−${formatElevation(summary.descentM)}` : '…'} />
          <Metric label="Altitude min / max" value={summary ? `${Math.round(summary.minM)} / ${Math.round(summary.maxM)} m` : '…'} />
        </div>
      )}
      {elevation.status === 'error' && (
        <p className="text-xs text-danger" role="alert">
          Altitudes indisponibles (tuiles de relief non joignables) : la distance reste valable.
        </p>
      )}
      <p className="text-xs text-muted">Distances en ligne droite entre les points ; altitudes du modèle de terrain affiché (relief à environ 10 à 30 m près).</p>

      <div className="flex gap-2">
        <button type="button" disabled={points.length === 0} onClick={() => useMeasureStore.getState().undo()} className={BUTTON}>
          <Undo2 className="size-4" aria-hidden="true" />
          Annuler le dernier
        </button>
        <button type="button" disabled={points.length === 0} onClick={() => useMeasureStore.getState().clear()} className={BUTTON}>
          Effacer
        </button>
      </div>
    </section>
  );
}
