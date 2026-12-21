import { FileUp, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { useDialogKeys } from '@/components/useDialogKeys';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { formatDistance, formatDuration } from '@/lib/format';
import { planTrip } from './plan';
import { dayLabel } from './tripExport';
import { applyTripImport } from './tripImport';
import { useTripImportStore } from './tripImportStore';
import { useTripsUiStore } from './tripsUiStore';

// Confirmation d'un voyage reçu (fichier ou lien) : étapes trouvées, puis ajout à Mes parcours et à Voyages.
export default function TripImportReview() {
  const pending = useTripImportStore((s) => s.pending);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => useTripImportStore.getState().close();
  useDialogKeys(close, closeRef);
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => (pending ? planTrip(pending.bundle.trip, pending.bundle.routes) : null), [pending]);

  if (!pending || !plan) return null;
  const { trip, routes } = pending.bundle;
  const info = trip.stageInfo;

  const run = async () => {
    setBusy(true);
    const ok = await applyTripImport(pending.bundle);
    setBusy(false);
    if (!ok) return;
    close();
    useToastStore.getState().push({ kind: 'success', message: `Voyage « ${trip.name} » importé : ${routes.length} parcours ajouté${routes.length > 1 ? 's' : ''} à Mes parcours.` });
    useTripsUiStore.getState().open(trip.id);
    useUiStore.setState({ panel: 'trips', panelCollapsed: false });
  };

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Importer un voyage"
      className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
    >
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <FileUp className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{trip.name}</h2>
          <p className="truncate text-xs text-muted">{pending.source}</p>
        </div>
        <button type="button" ref={closeRef} aria-label="Annuler l'import" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-3">
        <p className="text-sm">
          {routes.length} étape{routes.length > 1 ? 's' : ''} · {formatDistance(plan.distanceM)} · ≈ {formatDuration(plan.durationS)} de conduite
          {trip.startDate && plan.endDate ? ` · du ${dayLabel(new Date(`${trip.startDate}T12:00:00`))} au ${dayLabel(plan.endDate)}` : ''}
        </p>
        <ol className="space-y-1.5" aria-label="Étapes du voyage">
          {plan.stages.map((stage) => (
            <li key={stage.routeId} className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-sm font-medium break-words">
                Jour {stage.day} · {stage.route?.name}
              </div>
              <div className="text-xs text-muted">
                {ACTIVITY_INFO[stage.route!.activity].label} · {formatDistance(stage.distanceM)}
                {stage.info.lodging?.name ? ` · nuit : ${stage.info.lodging.name}` : ''}
                {stage.info.restAfter ? ` · puis ${stage.info.restAfter} jour${stage.info.restAfter > 1 ? 's' : ''} de repos` : ''}
              </div>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted">
          Les parcours sont ajoutés à Mes parcours{info || trip.checklist ? ', avec les réglages, notes, hébergements et préparatifs du voyage' : ''}. Votre progression et vos traces ne sont jamais touchées.
          {pending.source.includes('lien') ? ' Un lien ne contient que les tracés simplifiés : notes et horaires ne sont pas inclus.' : ''}
        </p>
      </div>

      <footer className="px-5 pt-1 pb-[calc(var(--safe-bottom)+1rem)]">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-lg font-bold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {busy ? 'Import…' : `Importer le voyage (${routes.length})`}
        </button>
      </footer>
    </section>
  );
}
