import { ArrowLeft, BarChart3, Eye, EyeOff, ListChecks, Maximize2, Play, Route as RouteIcon, Share2, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { fitPoints } from '@/features/map/camera';
import { routePath } from '@/features/routing/path';
import { formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { dayLabel } from './tripExport';
import { useAutoStore } from './autoStore';
import { launchTrip, currentStageIndex } from './tripRun';
import { useTripMapStore } from './tripMapStore';
import { TripPrepTab } from './TripPrepTab';
import { TripSettingsTab } from './TripSettingsTab';
import { TripBadge } from './tripSymbols';
import { TripShareTab } from './TripShareTab';
import { TripStagesTab } from './TripStagesTab';
import { TripStatsTab } from './TripStatsTab';
import { useTripsUiStore, type TripTab } from './tripsUiStore';
import { ICON, Metric, ON, PRIMARY, BUTTON } from './tripUi';
import { useTripData, type TripData } from './useTripData';
import { STATUS_LABEL, statusOf } from './types';

const TABS: { id: TripTab; label: string; icon: LucideIcon }[] = [
  { id: 'stages', label: 'Étapes', icon: RouteIcon },
  { id: 'settings', label: 'Réglages', icon: SlidersHorizontal },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'prep', label: 'Préparer', icon: ListChecks },
  { id: 'share', label: 'Partager', icon: Share2 },
];

// Un voyage ouvert : résumé, lancement, carte, puis étapes, réglages, statistiques, préparatifs et partage.
export function TripDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const loaded = useTripData(id);
  const tab = useTripsUiStore((s) => s.tab);
  const mapShown = useTripMapStore((s) => s.tripId === id);
  const hasStages = loaded.plan?.stages.some((s) => s.route) ?? false;
  const framed = useRef<string | null>(null);

  // Ouvrir un voyage affiche tous ses jours sur la carte, cadrés en entier ; fait une seule fois par voyage (on peut ensuite les masquer).
  useEffect(() => {
    if (!hasStages || framed.current === id) return;
    framed.current = id;
    useTripMapStore.getState().show(id);
    fitPoints(
      (loaded.plan?.stages ?? []).flatMap((s) => (s.route ? routePath(s.route) : [])),
    );
  }, [id, hasStages, loaded.plan]);

  // Quitter le voyage retire ses étapes de la carte, abandonne un calcul automatique en cours et la proposition non validée.
  useEffect(
    () => () => {
      useTripMapStore.getState().hide();
      useAutoStore.getState().dismiss();
      framed.current = null;
    },
    [id],
  );

  const { trip, plan, summary } = loaded;
  if (!trip || !plan || !summary) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <ArrowLeft className="size-4" aria-hidden="true" /> Retour
        </button>
        <p className="text-sm text-muted">Ce voyage n'existe plus.</p>
      </div>
    );
  }

  const data: TripData = { trip, plan, summary, routes: loaded.routes, tracks: loaded.tracks, vehicles: loaded.vehicles, vehicle: loaded.vehicle };
  const status = statusOf(trip);
  const stages = plan.stages.filter((s) => s.route);
  const next = currentStageIndex(trip, new Set(loaded.routes.map((r) => r.id)));
  const fresh = trip.startedAt === undefined && summary.progress.done === 0;
  const launchLabel = status === 'done' ? 'Voyage terminé' : fresh ? 'Lancer le voyage' : next === null ? 'Voyage terminé' : `Continuer : jour ${next + 1}`;

  const frameAll = () => fitPoints(stages.flatMap((s) => routePath(s.route!)));
  const toggleMap = () => {
    if (mapShown) {
      useTripMapStore.getState().hide();
      return;
    }
    useTripMapStore.getState().show(id);
    frameAll();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Retour à la liste" onClick={onBack} className={`${ICON} bg-surface-2`}>
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <TripBadge trip={trip} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-6 font-semibold break-words">{trip.name}</h3>
          <p className="text-xs text-muted">
            {STATUS_LABEL[status]}
            {trip.startDate && plan.endDate ? ` · du ${dayLabel(new Date(`${trip.startDate}T12:00:00`))} au ${dayLabel(plan.endDate)}` : ''}
          </p>
        </div>
      </div>

      {stages.length > 0 && (
        <div className="grid grid-cols-4 gap-x-2 rounded-2xl bg-surface-2 p-3">
          <Metric label="Étapes" value={String(plan.days)} />
          <Metric label="Distance" value={formatDistance(plan.distanceM)} />
          <Metric label="Dénivelé +" value={plan.ascentM === null ? '—' : formatElevation(plan.ascentM)} />
          <Metric label="Durée ≈" value={formatDuration(plan.durationS)} />
        </div>
      )}

      <div className={`grid gap-2 ${mapShown ? 'grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto]'}`}>
        <button type="button" disabled={stages.length === 0 || status === 'done' || (!fresh && next === null)} onClick={() => void launchTrip(trip.id)} className={PRIMARY}>
          <Play className="size-4 fill-current" aria-hidden="true" />
          {stages.length === 0 ? 'Ajoutez des étapes' : launchLabel}
        </button>
        <button type="button" disabled={stages.length === 0} aria-pressed={mapShown} onClick={toggleMap} className={`${BUTTON} ${mapShown ? ON : ''}`}>
          {mapShown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          {mapShown ? 'Masquer' : 'Carte'}
        </button>
        {mapShown && (
          <button type="button" onClick={frameAll} className={BUTTON}>
            <Maximize2 className="size-4" aria-hidden="true" />
            Tout voir
          </button>
        )}
      </div>

      <div role="tablist" aria-label="Sections du voyage" className="grid grid-cols-5 gap-1 rounded-2xl bg-surface-2 p-1">
        {TABS.map(({ id: tabId, label, icon: Icon }) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={tab === tabId}
            onClick={() => useTripsUiStore.getState().setTab(tabId)}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-accent ${tab === tabId ? 'bg-accent text-accent-fg' : 'text-fg'}`}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'stages' && <TripStagesTab data={data} />}
        {tab === 'settings' && <TripSettingsTab data={data} onDeleted={onBack} />}
        {tab === 'stats' && <TripStatsTab data={data} />}
        {tab === 'prep' && <TripPrepTab data={data} />}
        {tab === 'share' && <TripShareTab data={data} />}
      </div>
    </div>
  );
}
