import { Flag, Luggage, Play, X } from 'lucide-react';
import { useMemo } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { formatDistance } from '@/lib/format';
import { currentStageIndex, launchTrip } from './tripRun';
import { useTripRunStore } from './tripRunStore';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { infoOf } from './types';

// Voyage en cours sur la carte : prochaine étape à lancer, ou, une étape terminée, le passage à la suivante.
export function TripRunCard() {
  const tripId = useTripRunStore((s) => s.tripId);
  const trip = useTripsStore((s) => s.trips.find((t) => t.id === tripId) ?? null);
  const routes = useRoutesStore((s) => s.routes);
  const navStatus = useNavStore((s) => s.status);
  const navSource = useNavStore((s) => s.source?.id ?? null);
  const editing = useEditorStore((s) => s.active);
  const recording = useRecorderStore((s) => s.status !== 'idle');
  const quick = useQuickNavStore((s) => s.active);
  const busy = editing || recording || quick;
  const existing = useMemo(() => new Set(routes.map((r) => r.id)), [routes]);

  if (!trip || trip.finishedAt !== undefined || busy || navStatus === 'running') return null;

  const openTrip = () => {
    useTripsUiStore.getState().open(trip.id);
    useUiStore.setState({ panel: 'trips', panelCollapsed: false });
  };
  const quit = () => useTripRunStore.getState().end();

  // Étape qui vient d'être terminée en navigation : la suivante se lance en un toucher.
  const justDone = navStatus === 'arrived' && navSource ? trip.stageIds.indexOf(navSource) : -1;
  const after = justDone >= 0 ? trip.stageIds.findIndex((id, i) => i > justDone && existing.has(id) && !infoOf(trip, id).done) : -1;
  const next = justDone >= 0 ? (after >= 0 ? after : null) : currentStageIndex(trip, existing);
  if (navStatus === 'arrived' && justDone < 0) return null;
  if (next === null) return null;

  const route = routes.find((r) => r.id === trip.stageIds[next]);
  if (!route) return null;
  const finishedStage = justDone >= 0;

  return (
    <section aria-label="Voyage en cours" className="pointer-events-auto w-full rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line backdrop-blur-md">
      <div className="flex items-start gap-2">
        {finishedStage ? <Flag className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" /> : <Luggage className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{trip.name}</h2>
          <p className="text-sm">
            {finishedStage ? `Étape ${justDone + 1} terminée. ` : ''}
            Étape {next + 1}/{trip.stageIds.length} : <span className="font-medium">{route.name}</span> · {formatDistance(route.stats.distanceM)}
          </p>
        </div>
        <button type="button" aria-label="Quitter le voyage en cours" onClick={quit} className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void launchTrip(trip.id, next)}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Play className="size-4 fill-current" aria-hidden="true" />
          {finishedStage ? `Étape suivante : jour ${next + 1}` : `Démarrer le jour ${next + 1}`}
        </button>
        <button type="button" onClick={openTrip} className="min-h-11 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">
          Voyage
        </button>
      </div>
    </section>
  );
}
