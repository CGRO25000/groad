import { MapPin, Play, RefreshCw, Save, X, History } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useSheetHeight } from '@/app/useSheetHeight';
import { RatingBadge } from '@/features/analysis/EventList';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITIES } from '@/features/routes/types';
import { supportsTerrain } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatDistance, formatDuration } from '@/lib/format';
import { closeQuickNav, computeQuickRoute, saveQuickRoute, startQuickNavigation } from './quickNav';
import { QUICK_TERRAINS, useQuickNavStore } from './quickNavStore';

const CHIP = 'min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

function RoutingConsent() {
  const setConsent = useSettingsStore((s) => s.setRoutingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm">
      <p>L'itinéraire est calculé par un serveur : votre position et la destination lui sont envoyées.</p>
      <button
        type="button"
        onClick={() => setConsent(true)}
        className="min-h-11 w-full rounded-2xl bg-accent px-3 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Autoriser le calcul d'itinéraire
      </button>
    </div>
  );
}

// Naviguer vers une destination depuis ma position, comme dans une application de cartes.
export default function QuickNavSheet() {
  const ref = useRef<HTMLElement>(null);
  useSheetHeight(ref);

  const destination = useQuickNavStore((s) => s.destination);
  const activity = useQuickNavStore((s) => s.activity);
  const terrain = useQuickNavStore((s) => s.terrain);
  const status = useQuickNavStore((s) => s.status);
  const route = useQuickNavStore((s) => s.route);
  const error = useQuickNavStore((s) => s.error);
  const picking = useQuickNavStore((s) => s.picking);
  const recents = useQuickNavStore((s) => s.recents);
  const consent = useSettingsStore((s) => s.routingConsent);
  const store = useQuickNavStore.getState;

  // L'itinéraire se recalcule dès que la destination, le véhicule ou le terrain changent.
  useEffect(() => {
    if (!destination) return;
    const timer = setTimeout(() => void computeQuickRoute(), 250);
    return () => clearTimeout(timer);
  }, [destination, activity, terrain, consent]);

  const busy = status === 'locating' || status === 'computing';

  return (
    <section
      ref={ref}
      aria-label="Naviguer"
      className="animate-sheet fixed inset-x-0 bottom-0 z-30 flex max-h-[62dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-[calc(var(--safe-top)+var(--btn)+1.5rem)] md:bottom-auto md:left-4 md:max-h-[calc(100dvh-var(--safe-top)-var(--btn)-6rem)] md:w-96 md:rounded-3xl"
    >
      <header className="flex items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="min-w-0 flex-1 text-lg font-semibold">Naviguer</h2>
        <button
          type="button"
          aria-label="Fermer"
          onClick={closeQuickNav}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-2">
        <PlaceSearch
          ariaLabel="Destination"
          placeholder="Où allez-vous ?"
          value={destination?.label ?? null}
          onChoose={(place) => store().setDestination(place)}
          onClear={() => store().setDestination(null)}
          actions={
            <button
              type="button"
              aria-label="Choisir sur la carte"
              title="Choisir sur la carte"
              aria-pressed={picking}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => store().setPicking(!picking)}
              className={`mr-1 grid size-11 shrink-0 place-items-center rounded-full ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent ${
                picking ? 'bg-accent text-accent-fg' : 'bg-surface'
              }`}
            >
              <MapPin className="size-4" aria-hidden="true" />
            </button>
          }
        />
        {picking && <p className="px-2 text-sm text-muted">Touchez la carte.</p>}

        {!destination && recents.length > 0 && (
          <ul className="space-y-1" aria-label="Destinations récentes">
            {recents.map((recent) => (
              <li key={`${recent.lngLat[0]},${recent.lngLat[1]}`}>
                <button
                  type="button"
                  onClick={() => store().setDestination(recent)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <History className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{recent.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div role="radiogroup" aria-label="Véhicule" className="no-scrollbar flex gap-2 overflow-x-auto">
          {ACTIVITIES.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={activity === id}
              onClick={() => store().setActivity(id)}
              className={`${CHIP} ${activity === id ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
            >
              {ACTIVITY_INFO[id].label}
            </button>
          ))}
        </div>

        {supportsTerrain(activity) && (
          <div role="radiogroup" aria-label="Type de trajet" className="grid grid-cols-3 gap-2">
            {QUICK_TERRAINS.map(({ label, terrain: value }) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={terrain === value}
                onClick={() => store().setTerrain(value)}
                className={`${CHIP} ${terrain === value ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {destination && !consent && <RoutingConsent />}

        {busy && (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
            {status === 'locating' ? 'Recherche de votre position…' : "Calcul de l'itinéraire…"}
          </p>
        )}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        {route && status === 'ready' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 p-3">
            <div>
              <div className="text-xl font-semibold tabular-nums">{formatDuration(route.stats.durationS)}</div>
              <div className="text-sm text-muted tabular-nums">{formatDistance(route.stats.distanceM)}</div>
            </div>
            {route.rating && <RatingBadge rating={route.rating} activity={route.activity} />}
          </div>
        )}
      </div>

      <footer className="flex shrink-0 gap-2 px-4 pt-1 pb-[calc(var(--safe-bottom)+0.75rem)]">
        <button
          type="button"
          aria-label="Enregistrer le parcours"
          title="Enregistrer le parcours"
          disabled={status !== 'ready'}
          onClick={() => void saveQuickRoute()}
          className="grid min-h-[calc(var(--btn)*0.95)] w-[calc(var(--btn)*0.95)] shrink-0 place-items-center rounded-2xl bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
        >
          <Save className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={status !== 'ready'}
          onClick={() => startQuickNavigation()}
          className="flex min-h-[calc(var(--btn)*1.05)] flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-lg font-bold text-accent-fg shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
        >
          <Play className="size-6 fill-current" aria-hidden="true" />
          Démarrer la navigation
        </button>
      </footer>
    </section>
  );
}
