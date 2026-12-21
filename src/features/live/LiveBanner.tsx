import { useUiStore } from '@/app/uiStore';
import { stopLive } from './liveController';
import { useLiveStore } from './liveStore';

// Rappel permanent tant que la position est partagée : on ne doit pas pouvoir l'oublier.
export function LiveBanner() {
  const active = useLiveStore((s) => s.session !== null);
  const failing = useLiveStore((s) => s.status === 'error');
  if (!active) return null;

  return (
    <section aria-label="Partage en direct" className="pointer-events-auto flex w-full items-center gap-1 rounded-full bg-surface/95 py-1 pr-1 pl-4 shadow-lg ring-1 ring-line backdrop-blur">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${failing ? 'bg-danger' : 'animate-pulse bg-emerald-400'}`} />
      <button
        type="button"
        onClick={() => useUiStore.getState().togglePanel('live')}
        className="min-h-11 min-w-0 flex-1 truncate px-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
      >
        {failing ? 'Position non envoyée' : 'Position partagée'}
      </button>
      <button type="button" onClick={() => void stopLive()} className="min-h-11 shrink-0 rounded-full bg-surface-2 px-4 text-sm font-semibold text-danger focus-visible:outline-2 focus-visible:outline-accent">
        Arrêter
      </button>
    </section>
  );
}
