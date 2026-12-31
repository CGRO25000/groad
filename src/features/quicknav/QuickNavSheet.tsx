import { MapPin, Play, RefreshCw, Save, Send, X, History, Keyboard } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSheetHeight } from '@/app/useSheetHeight';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useOfflineModeStore } from '@/features/offline/offlineMode';
import { isCompactLayout, useCompactLayout } from '@/app/useCompactLayout';
import { SheetHandle } from '@/components/SheetHandle';
import { RatingBadge } from '@/features/analysis/EventList';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { PathProfile } from '@/features/routes/PathProfile';
import { ACTIVITY_ORDER } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { isMotorized, supportsTerrain } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { shareRoute } from '@/features/share/shareRoute';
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
  const compact = useCompactLayout();
  useSheetHeight(ref, compact);
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [viewport, setViewport] = useState<{ bottom: number; height: number } | null>(null);
  const wasPicking = useRef(false);

  const destination = useQuickNavStore((s) => s.destination);
  const activity = useQuickNavStore((s) => s.activity);
  const terrain = useQuickNavStore((s) => s.terrain);
  const avoid = useQuickNavStore((s) => s.avoid);
  const status = useQuickNavStore((s) => s.status);
  const route = useQuickNavStore((s) => s.route);
  const error = useQuickNavStore((s) => s.error);
  const picking = useQuickNavStore((s) => s.picking);
  const recents = useQuickNavStore((s) => s.recents);
  const consent = useSettingsStore((s) => s.routingConsent);
  const offlineChosen = useOfflineModeStore((s) => s.on);
  const online = useOnlineStatus();
  const offline = offlineChosen || !online;
  const store = useQuickNavStore.getState;

  useEffect(() => {
    if (!editing || !compact || !window.visualViewport) {
      setViewport(null);
      return;
    }
    const visualViewport = window.visualViewport;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setViewport({
        bottom: Math.max(0, Math.max(window.innerHeight, document.documentElement.clientHeight) - visualViewport.height - visualViewport.offsetTop),
        height: visualViewport.height,
      });
    };
    // Le clavier fait émettre ces événements en rafale : une seule mise à jour par image.
    const update = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    visualViewport.addEventListener('resize', update);
    visualViewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      visualViewport.removeEventListener('resize', update);
      visualViewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [editing, compact]);

  useEffect(() => {
    if (wasPicking.current && !picking) setCollapsed(false);
    wasPicking.current = picking;
  }, [picking]);

  const dismissKeyboard = () => ref.current?.querySelector<HTMLInputElement>('input[aria-label="Destination"]')?.blur();

  // L'itinéraire se recalcule dès que la destination, le véhicule ou le terrain changent : sans attendre pour une nouvelle destination,
  // avec un court délai pour un changement de véhicule ou de terrain (plusieurs touches de suite ne donnent qu'un calcul).
  const lastDestination = useRef(destination);
  useEffect(() => {
    const sameDestination = lastDestination.current === destination;
    lastDestination.current = destination;
    if (!destination) return;
    const timer = setTimeout(() => void computeQuickRoute(), sameDestination ? 250 : 0);
    return () => clearTimeout(timer);
  }, [destination, activity, terrain, avoid, consent]);

  const busy = status === 'locating' || status === 'computing';
  // Aperçu du profil d'altitude de l'itinéraire calculé.
  const previewCoords = useMemo(() => (route && status === 'ready' ? routePath(route) : []), [route, status]);

  return (
    <section
      ref={ref}
      aria-label="Naviguer"
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.getAttribute('aria-label') === 'Destination') setEditing(true);
      }}
      onBlurCapture={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.getAttribute('aria-label') === 'Destination') setEditing(false);
      }}
      style={viewport ? { bottom: viewport.bottom, maxHeight: Math.max(96, viewport.height * 0.68) } : undefined}
      className={`animate-sheet fixed z-30 flex flex-col bg-surface text-fg shadow-2xl ring-1 ring-line ${compact ? 'inset-x-0 bottom-0 max-h-[62dvh] rounded-t-3xl' : 'top-[calc(var(--safe-top)+var(--btn)+1.5rem)] left-4 max-h-[calc(100dvh-var(--safe-top)-var(--btn)-6rem)] w-96 rounded-3xl'}`}
    >
      <div className={compact && editing ? 'hidden' : ''}>
        <SheetHandle collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} what="la recherche" showOnWide={compact} />
      </div>
      <header className={`${compact && editing ? 'hidden' : ''} flex items-center gap-2 px-4 pb-2 ${compact ? '' : 'pt-3'}`}>
        <h2 className="min-w-0 flex-1 text-lg font-semibold">Naviguer</h2>
        {compact && collapsed && <span className="min-w-0 flex-1 truncate text-sm text-muted">{picking ? 'Touchez la carte' : (destination?.label ?? 'Choisir une destination')}</span>}
        {compact && collapsed && picking && (
          <button type="button" aria-label="Annuler la sélection sur la carte" title="Annuler la sélection sur la carte" onClick={() => store().setPicking(false)} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
            <MapPin className="size-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-label="Fermer"
          onClick={closeQuickNav}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" />
        </button>
      </header>

      <div className={`min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-2 ${compact && editing ? 'pt-3' : ''} ${compact && collapsed ? 'hidden' : ''}`}>
        <PlaceSearch
          ariaLabel="Destination"
          placeholder="Où allez-vous ?"
          value={destination?.label ?? null}
          preserveDraftOnBlur
          onChoose={(place) => store().setDestination(place)}
          onClear={() => store().setDestination(null)}
          actions={
            <>
            {compact && editing && (
              <button type="button" aria-label="Masquer le clavier" title="Masquer le clavier" onMouseDown={(event) => event.preventDefault()} onClick={dismissKeyboard} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent">
                <Keyboard className="size-5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="Choisir sur la carte"
              title="Choisir sur la carte"
              aria-pressed={picking}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                dismissKeyboard();
                store().setPicking(!picking);
                if (!picking && isCompactLayout()) setCollapsed(true);
              }}
              className={`mr-1 grid size-11 shrink-0 place-items-center rounded-full ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent ${
                picking ? 'bg-accent text-accent-fg' : 'bg-surface'
              }`}
            >
              <MapPin className="size-4" aria-hidden="true" />
            </button>
            </>
          }
        />
        {picking && <p className="px-2 text-sm text-muted">Touchez la carte.</p>}

        {!destination && recents.length > 0 && (
          <ul className={`${compact && editing ? 'hidden' : ''} space-y-1`} aria-label="Destinations récentes">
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

        <div role="radiogroup" aria-label="Véhicule" className={`${compact && editing ? 'hidden' : ''} no-scrollbar flex gap-2 overflow-x-auto`}>
          {ACTIVITY_ORDER.map((id) => (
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
          <div role="radiogroup" aria-label="Type de trajet" className={`${compact && editing ? 'hidden' : ''} grid grid-cols-3 gap-2`}>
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

        {isMotorized(activity) && (
          <div role="group" aria-label="Voies à éviter" className={`${compact && editing ? 'hidden' : ''} grid grid-cols-2 gap-2`}>
            <button
              type="button"
              aria-pressed={avoid.tolls === true}
              onClick={() => store().setAvoid({ ...avoid, tolls: !avoid.tolls })}
              className={`${CHIP} ${avoid.tolls ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
            >
              Sans péages
            </button>
            <button
              type="button"
              aria-pressed={avoid.motorways === true}
              onClick={() => store().setAvoid({ ...avoid, motorways: !avoid.motorways })}
              className={`${CHIP} ${avoid.motorways ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
            >
              Sans autoroutes
            </button>
            {activity === 'moto' && (
              <button
                type="button"
                aria-pressed={avoid.curvy === true}
                onClick={() => store().setAvoid({ ...avoid, curvy: !avoid.curvy })}
                title="Petites routes sinueuses plutôt que grands axes"
                className={`${CHIP} col-span-2 ${avoid.curvy ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                Un maximum de virages
              </button>
            )}
          </div>
        )}

        {destination && !consent && !offline && <RoutingConsent />}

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
        {previewCoords.length >= 2 && !(compact && editing) && <PathProfile coords={previewCoords} />}
      </div>

      <footer className={`${compact && (editing || collapsed) ? 'hidden' : ''} shrink-0 space-y-2 px-4 pt-1 pb-[calc(var(--safe-bottom)+0.75rem)]`}>
        {route && status === 'ready' && (
          <div role="status" aria-label="Itinéraire calculé" className="flex items-center gap-3 px-1">
            <span className="text-xl font-semibold tabular-nums">{formatDuration(route.stats.durationS)}</span>
            <span className="min-w-0 flex-1 text-sm text-muted tabular-nums">{formatDistance(route.stats.distanceM)}</span>
            {route.rating && <RatingBadge rating={route.rating} activity={route.activity} />}
          </div>
        )}
        <div className="flex gap-2">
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
            aria-label="Partager le trajet"
            title="Partager le trajet"
            disabled={status !== 'ready' || !route}
            onClick={() => route && void shareRoute({ name: route.name, activity: route.activity, coords: previewCoords })}
            className="grid min-h-[calc(var(--btn)*0.95)] w-[calc(var(--btn)*0.95)] shrink-0 place-items-center rounded-2xl bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
          >
            <Send className="size-5" aria-hidden="true" />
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
        </div>
      </footer>
    </section>
  );
}
