import { ArrowDown, ArrowUp, ChevronDown, Crosshair, LocateFixed, Moon, RefreshCw, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useToastStore } from '@/components/toastStore';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useViewStore } from '@/features/map/viewStore';
import { POI_INFO } from '@/features/poi/poi';
import { PoiGlyph } from '@/features/poi/PoiFinder';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { defaultActivity, defaultAvoid } from '@/features/routes/defaults';
import { newId } from '@/features/routes/routesStore';
import { DEFAULT_TERRAIN, isMotorized, supportsTerrain } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { ACTIVITY_ORDER } from '@/features/routes/types';
import { autoSignature, routeSignature } from './autoRoute';
import { useAutoStore } from './autoStore';
import { addWaypoint, moveUserWaypoint, removeWaypoint, setOvernight } from './tripEdit';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { BUTTON, ICON, ON, PRIMARY, Segmented } from './tripUi';
import type { TripData } from './useTripData';
import { DEFAULT_BREAK_MIN, DEFAULT_START_TIME, LIMITS, noRepeatOf, type Trip, type TripWaypoint } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const TERRAIN_CHOICES = [
  { id: 20, label: 'Routes' },
  { id: 50, label: 'Mixte' },
  { id: 70, label: 'Pistes' },
  { id: 100, label: 'Tout-terrain' },
] as const;

const nearestTerrain = (terrain: number): number => TERRAIN_CHOICES.reduce<number>((best, c) => (Math.abs(c.id - terrain) < Math.abs(best - terrain) ? c.id : best), TERRAIN_CHOICES[0].id);

// Délai avant de recalculer après une modification : plusieurs changements de suite ne lancent qu'un calcul.
const RECALC_DELAY_MS = 1200;

function routerHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function Consent() {
  const routerUrl = useSettingsStore((s) => s.routerUrl);
  const setRoutingConsent = useSettingsStore((s) => s.setRoutingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface p-3 text-sm">
      <p>
        L'itinéraire est calculé par un serveur : les coordonnées des lieux du voyage sont envoyées à <strong>{routerHost(routerUrl)}</strong>. Aucune autre donnée n'est transmise.
      </p>
      <button type="button" onClick={() => setRoutingConsent(true)} className={`${PRIMARY} w-full`}>
        Autoriser le calcul d'itinéraire
      </button>
    </div>
  );
}

function WaypointRow({ trip, point, index, count, step, canUp, canDown }: { trip: Trip; point: TripWaypoint; index: number; count: number; step: number; canUp: boolean; canDown: boolean }) {
  const first = index === 0;
  const last = index === count - 1;
  const role = first ? 'Départ' : last ? 'Arrivée' : point.poi ? POI_INFO[point.poi].label : `Étape ${step}`;
  return (
    <li className="space-y-1 rounded-2xl bg-surface p-2.5">
      <div className="flex items-baseline gap-2">
        <span className="shrink-0 text-xs font-semibold tracking-wide text-muted uppercase">{role}</span>
        <span className="min-w-0 flex-1 font-medium break-words">{point.name}</span>
        {point.poi && <PoiGlyph kind={point.poi} />}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" aria-label={`Monter ${point.name}`} disabled={!canUp} onClick={() => update(trip.id, (t) => moveUserWaypoint(t, index, -1))} className={`${ICON} bg-surface-2`}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label={`Descendre ${point.name}`} disabled={!canDown} onClick={() => update(trip.id, (t) => moveUserWaypoint(t, index, 1))} className={`${ICON} bg-surface-2`}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </button>
        {!first && !last && (
          <button
            type="button"
            aria-pressed={point.overnight === true}
            aria-label={`Nuit ici à ${point.name}`}
            onClick={() => update(trip.id, (t) => setOvernight(t, point.id, point.overnight !== true))}
            className={`${BUTTON} ${point.overnight ? ON : ''}`}
          >
            <Moon className="size-4" aria-hidden="true" />
            Nuit ici
          </button>
        )}
        <button type="button" aria-label={`Retirer ${point.name}`} onClick={() => update(trip.id, (t) => removeWaypoint(t, point.id))} className={`${ICON} ml-auto bg-surface-2`}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function AddWaypoint({ trip }: { trip: Trip }) {
  const fix = useGpsStore((s) => s.fix);
  const add = (name: string, lngLat: TripWaypoint['lngLat']) => update(trip.id, (t) => addWaypoint(t, { id: newId(), name, lngLat }));
  const count = trip.waypoints?.length ?? 0;
  const full = count >= LIMITS.waypoints;

  return (
    <div className="space-y-2 rounded-2xl bg-surface p-3 ring-2 ring-accent">
      <h4 className="text-sm font-semibold">{count === 0 ? 'Par où commence le voyage ?' : count === 1 ? 'Où arrive-t-il ?' : 'Ajouter un lieu'}</h4>
      <PlaceSearch ariaLabel="Ajouter un lieu au voyage" placeholder="Ville, adresse ou coordonnées" value={null} onChoose={({ lngLat, label }) => add(label, lngLat)} />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={full}
          onClick={() => {
            if (fix) add('Ma position', [fix.lng, fix.lat]);
            else {
              startGps();
              useToastStore.getState().push({ kind: 'info', message: 'Recherche de la position GPS : touchez « Ma position » dans un instant.' });
            }
          }}
          className={`${BUTTON} flex-1`}
        >
          <LocateFixed className="size-4" aria-hidden="true" />
          Ma position
        </button>
        <button type="button" disabled={full} onClick={() => add('Point de la carte', useViewStore.getState().center)} className={`${BUTTON} flex-1`}>
          <Crosshair className="size-4" aria-hidden="true" />
          Centre de la carte
        </button>
      </div>
      {full && <p className="text-xs text-muted">Nombre maximal de lieux atteint ({LIMITS.waypoints}).</p>}
    </div>
  );
}

function progressText(phase: 'routing' | 'elevation' | 'places', done: number, total: number): string {
  if (phase === 'routing') return `Calcul de l'itinéraire… ${done}/${total}`;
  if (phase === 'elevation') return 'Relief du trajet…';
  return `Recherche des pauses et hébergements… jour ${Math.min(done + 1, total)}/${total}`;
}

// Itinéraire automatique : on saisit les lieux dans l'ordre, l'application calcule le trajet, crée les étapes (journées) avec pauses et nuits, et recalcule dès que les lieux ou les réglages changent.
export function TripAutoSection({ data }: { data: TripData }) {
  const { trip, vehicle } = data;
  const points = trip.waypoints ?? [];
  // Les pauses et nuits proposées se gèrent dans les sous-étapes de chaque jour : ici, seulement les lieux du voyage.
  const places = points.flatMap((w, i) => (w.auto ? [] : [{ w, i }]));
  const hasStages = (trip.autoRouteIds?.length ?? 0) > 0;
  const [open, setOpen] = useState(!hasStages);
  const online = useOnlineStatus();
  const consent = useSettingsStore((s) => s.routingConsent);
  const routerUrl = useSettingsStore((s) => s.routerUrl);
  const mine = useAutoStore((s) => s.tripId === trip.id);
  const status = useAutoStore((s) => (s.tripId === trip.id ? s.status : 'idle'));
  const progress = useAutoStore((s) => (s.tripId === trip.id ? s.progress : null));
  const error = useAutoStore((s) => (s.tripId === trip.id ? s.error : null));

  const activity = trip.activity ?? vehicle?.activity ?? defaultActivity();
  const terrain = nearestTerrain(trip.terrain ?? DEFAULT_TERRAIN);
  const busy = status === 'computing' || status === 'applying';
  const chosenAvoid = trip.avoid ?? defaultAvoid();
  const avoid = isMotorized(activity) ? chosenAvoid : undefined;
  const noRepeat = noRepeatOf(trip);
  const manualStages = trip.stageIds.filter((id) => !(trip.autoRouteIds ?? []).includes(id)).length;
  const signature = autoSignature(trip, activity, terrain, vehicle?.id ?? null, avoid);

  const compute = (ask: boolean, mode: 'plan' | 'route' = 'plan') => {
    if (ask && manualStages > 0 && !window.confirm(`Remplacer les ${trip.stageIds.length} étapes actuelles par les journées calculées ? Vos parcours restent dans « Mes parcours ».`)) return;
    useAutoStore.getState().start({ trip, activity, terrain, avoid, vehicle, routerUrl, mode }, { apply: true });
  };

  // Les étapes créées suivent les lieux et les réglages : un changement de lieu ou de réglage relance le calcul complet, une sous-étape ajoutée, déplacée ou retirée seulement le tracé (sauf si des étapes saisies à la main seraient perdues).
  const routeSig = routeSignature(points);
  const baseline = useRef(signature);
  const routeBaseline = useRef(routeSig);
  const planStale = hasStages && (trip.autoSig ?? baseline.current) !== signature;
  const routeStale = hasStages && !planStale && (trip.routeSig ?? routeBaseline.current) !== routeSig;
  const stale = planStale || routeStale;
  const key = `${signature}|${routeSig}`;
  const lastTried = useRef<string | null>(null);
  const run = useRef(compute);
  run.current = compute;
  const canAuto = consent && online && places.length >= 2 && manualStages === 0;
  useEffect(() => {
    if (!stale || !canAuto || busy || key === lastTried.current) return;
    const mode = planStale ? 'plan' : 'route';
    const timer = window.setTimeout(() => {
      lastTried.current = key;
      run.current(false, mode);
    }, RECALC_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [stale, planStale, canAuto, busy, key]);

  return (
    <section aria-label="Itinéraire automatique" className="space-y-3 rounded-3xl bg-accent/10 p-4 ring-2 ring-accent/50">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-accent">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
          <Sparkles className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-6 font-bold">Itinéraire automatique</span>
          <span className="block text-sm text-muted">{hasStages ? `${places.length} lieux · étapes mises à jour à chaque changement.` : 'Saisissez les lieux : trajet, étapes, pauses et nuits sont calculés.'}</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {status === 'computing' && (
        <p role="status" className="text-sm text-muted">
          {progress ? progressText(progress.phase, progress.done, progress.total) : 'Démarrage…'}
        </p>
      )}
      {status === 'applying' && (
        <p role="status" className="text-sm text-muted">
          Création des étapes…
        </p>
      )}
      {mine && status === 'error' && error && (
        <p role="alert" className="rounded-xl bg-[#fde68a] px-3 py-2 text-sm text-[#111827]">
          {error}
        </p>
      )}
      {!open && stale && !busy && !canAuto && places.length >= 2 && (
        <div className="space-y-2 text-sm">
          <p>{planStale ? 'Les lieux ou les réglages ont changé : le trajet doit être recalculé.' : 'Les sous-étapes ont changé : le trajet doit être recalculé.'}</p>
          {!consent ? <Consent /> : !online ? <p className="text-muted">Hors connexion : l’itinéraire se calcule avec Internet.</p> : (
            <button type="button" onClick={() => compute(true)} className={`${PRIMARY} w-full`}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Recalculer
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="space-y-3">
          {places.length === 0 ? (
            <p className="text-sm text-muted">Ajoutez le départ, les lieux où vous voulez passer, puis l’arrivée, dans l’ordre.</p>
          ) : (
            <ol aria-label="Lieux du voyage" className="space-y-1.5">
              {places.map(({ w, i }, k) => (
                <WaypointRow key={w.id} trip={trip} point={w} index={i} count={points.length} step={k} canUp={k > 0} canDown={k < places.length - 1} />
              ))}
            </ol>
          )}
          <AddWaypoint trip={trip} />

          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-sm font-medium">Véhicule de l’itinéraire</p>
            <Segmented label="Véhicule de l’itinéraire" value={activity} options={ACTIVITY_ORDER.map((a) => ({ id: a, label: ACTIVITY_INFO[a].label }))} onChange={(next) => update(trip.id, (t) => ({ ...t, activity: next }))} />
            {supportsTerrain(activity) && (
              <>
                <p className="text-sm font-medium">Terrain</p>
                <Segmented label="Terrain" value={terrain} options={TERRAIN_CHOICES.map((c) => ({ id: c.id, label: c.label }))} onChange={(next) => update(trip.id, (t) => ({ ...t, terrain: next }))} />
              </>
            )}
            <div role="group" aria-label="Options du trajet" className="flex flex-wrap gap-2">
              {isMotorized(activity) && (
                <>
                  <button type="button" aria-pressed={chosenAvoid.tolls === true} onClick={() => update(trip.id, (t) => ({ ...t, avoid: { ...chosenAvoid, tolls: chosenAvoid.tolls !== true } }))} className={`${BUTTON} ${chosenAvoid.tolls ? ON : ''}`}>
                    Sans péages
                  </button>
                  <button type="button" aria-pressed={chosenAvoid.motorways === true} onClick={() => update(trip.id, (t) => ({ ...t, avoid: { ...chosenAvoid, motorways: chosenAvoid.motorways !== true } }))} className={`${BUTTON} ${chosenAvoid.motorways ? ON : ''}`}>
                    Sans autoroutes
                  </button>
                  {activity === 'moto' && (
                    <button type="button" aria-pressed={chosenAvoid.curvy === true} title="Petites routes sinueuses plutôt que grands axes" onClick={() => update(trip.id, (t) => ({ ...t, avoid: { ...chosenAvoid, curvy: chosenAvoid.curvy !== true } }))} className={`${BUTTON} ${chosenAvoid.curvy ? ON : ''}`}>
                      Un maximum de virages
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                aria-pressed={noRepeat}
                title="Évite de repasser deux fois par la même route"
                onClick={() => update(trip.id, (t) => (noRepeatOf(t) ? { ...t, noRepeat: false } : { ...t, noRepeat: undefined }))}
                className={`${BUTTON} ${noRepeat ? ON : ''}`}
              >
                Sans repasser
              </button>
            </div>
            <p className="text-xs text-muted">
              Conduite max. {trip.maxHoursPerDay} h par jour · départ {trip.startTime ?? DEFAULT_START_TIME} · pauses {trip.breakMin ?? DEFAULT_BREAK_MIN} min.{' '}
              <button type="button" onClick={() => useTripsUiStore.getState().setTab('settings')} className="min-h-11 font-medium underline focus-visible:outline-2 focus-visible:outline-accent">
                Modifier dans Réglages
              </button>
            </p>
          </div>

          {!consent && places.length >= 2 && <Consent />}
          {!online && places.length >= 2 && <p className="text-sm text-muted">Hors connexion : l’itinéraire se calcule avec Internet.</p>}

          <div className="flex gap-2">
            <button type="button" disabled={places.length < 2 || !consent || !online || busy} onClick={() => compute(true)} className={`${PRIMARY} flex-1`}>
              <RefreshCw className={`size-4 ${status === 'computing' ? 'animate-spin' : ''}`} aria-hidden="true" />
              {hasStages ? 'Recalculer' : "Calculer l'itinéraire et les étapes"}
            </button>
            {status === 'computing' && (
              <button type="button" onClick={() => useAutoStore.getState().cancel()} className={BUTTON}>
                Annuler
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
