import { ArrowDown, ArrowUp, BedDouble, ChevronDown, Coffee, Crosshair, Fuel, LocateFixed, Moon, Plus, RefreshCw, Sparkles, TriangleAlert, Utensils, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useToastStore } from '@/components/toastStore';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useViewStore } from '@/features/map/viewStore';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { defaultActivity, defaultAvoid } from '@/features/routes/defaults';
import { newId } from '@/features/routes/routesStore';
import { DEFAULT_TERRAIN, isMotorized, supportsTerrain } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { ACTIVITY_ORDER } from '@/features/routes/types';
import { formatDistance, formatDuration } from '@/lib/format';
import { autoSignature, type DayPlan, type StopPlan } from './autoRoute';
import { useAutoStore } from './autoStore';
import { addWaypoint, moveWaypoint, removeWaypoint, setOvernight } from './tripEdit';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { BUTTON, ICON, ON, PRIMARY, Segmented } from './tripUi';
import type { TripData } from './useTripData';
import { DEFAULT_BREAK_MIN, DEFAULT_START_TIME, type Trip, type TripWaypoint } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const TERRAIN_CHOICES = [
  { id: 20, label: 'Routes' },
  { id: 50, label: 'Mixte' },
  { id: 70, label: 'Pistes' },
  { id: 100, label: 'Tout-terrain' },
] as const;

const nearestTerrain = (terrain: number): number => TERRAIN_CHOICES.reduce<number>((best, c) => (Math.abs(c.id - terrain) < Math.abs(best - terrain) ? c.id : best), TERRAIN_CHOICES[0].id);

const STOP_ICON = { lunch: Utensils, rest: Coffee, fuel: Fuel } as const;
const STOP_LABEL = { lunch: 'Déjeuner', rest: 'Pause', fuel: 'Plein' } as const;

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

function WaypointRow({ trip, point, index, count }: { trip: Trip; point: TripWaypoint; index: number; count: number }) {
  const first = index === 0;
  const last = index === count - 1;
  const role = first ? 'Départ' : last ? 'Arrivée' : `Étape ${index}`;
  return (
    <li className="space-y-1 rounded-2xl bg-surface p-2.5">
      <div className="flex items-baseline gap-2">
        <span className="shrink-0 text-xs font-semibold tracking-wide text-muted uppercase">{role}</span>
        <span className="min-w-0 flex-1 font-medium break-words">{point.name}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" aria-label={`Monter ${point.name}`} disabled={first} onClick={() => update(trip.id, (t) => moveWaypoint(t, index, -1))} className={`${ICON} bg-surface-2`}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label={`Descendre ${point.name}`} disabled={last} onClick={() => update(trip.id, (t) => moveWaypoint(t, index, 1))} className={`${ICON} bg-surface-2`}>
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
  const full = (trip.waypoints?.length ?? 0) >= 30;
  const count = trip.waypoints?.length ?? 0;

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
      {full && <p className="text-xs text-muted">Nombre maximal de lieux atteint (30).</p>}
    </div>
  );
}

function Stop({ stop }: { stop: StopPlan }) {
  const Icon = STOP_ICON[stop.kind];
  return (
    <li className="flex items-start gap-1.5 text-xs">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0 break-words">
        <span className="tabular-nums">{stop.at}</span> · {STOP_LABEL[stop.kind]} ≈ {stop.minutes} min · {stop.place?.name ?? <span className="text-muted">lieu à choisir sur le trajet</span>}
      </span>
    </li>
  );
}

function Day({ day, last }: { day: DayPlan; last: boolean }) {
  return (
    <li className="space-y-1.5 rounded-2xl bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Jour {day.index + 1}</span>
        <span className="text-xs text-muted tabular-nums">
          {formatDistance(day.distanceM)} · ≈ {formatDuration(day.driveS)}
        </span>
      </div>
      <p className="font-medium break-words">
        {day.from.name} → {day.to.name}
      </p>
      <p className="text-xs text-muted tabular-nums">
        Départ {day.startTime}
        {day.suggestedStart ? ' (avancé : coucher du soleil)' : ''} · arrivée ≈ {day.arrival}
      </p>
      {day.stops.length > 0 && (
        <ul aria-label={`Pauses du jour ${day.index + 1}`} className="space-y-1">
          {day.stops.map((stop) => (
            <Stop key={`${stop.kind}-${stop.alongM}`} stop={stop} />
          ))}
        </ul>
      )}
      {!last && (
        <p className="flex items-start gap-1.5 text-xs">
          <BedDouble className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0 break-words">{day.stay ? `Nuit : ${day.stay.name}` : <span className="text-muted">Hébergement à trouver</span>}</span>
        </p>
      )}
      {day.notes.map((note) => (
        <p key={note} className="flex gap-1.5 rounded-xl bg-[#fde68a] px-2.5 py-1.5 text-xs text-[#111827]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {note}
        </p>
      ))}
    </li>
  );
}

function progressText(phase: 'routing' | 'elevation' | 'places', done: number, total: number): string {
  if (phase === 'routing') return `Calcul de l'itinéraire… ${done}/${total}`;
  if (phase === 'elevation') return 'Relief du trajet…';
  return `Recherche des pauses et hébergements… jour ${Math.min(done + 1, total)}/${total}`;
}

// Itinéraire automatique : on saisit les lieux dans l'ordre, l'application calcule le trajet, découpe les journées et propose pauses, hébergements et heures de départ.
export function TripAutoSection({ data }: { data: TripData }) {
  const { trip, vehicle } = data;
  const points = trip.waypoints ?? [];
  const [open, setOpen] = useState(trip.stageIds.length === 0 || points.length > 0);
  const online = useOnlineStatus();
  const consent = useSettingsStore((s) => s.routingConsent);
  const routerUrl = useSettingsStore((s) => s.routerUrl);
  const mine = useAutoStore((s) => s.tripId === trip.id);
  const status = useAutoStore((s) => (s.tripId === trip.id ? s.status : 'idle'));
  const progress = useAutoStore((s) => (s.tripId === trip.id ? s.progress : null));
  const result = useAutoStore((s) => (s.tripId === trip.id ? s.result : null));
  const error = useAutoStore((s) => (s.tripId === trip.id ? s.error : null));

  const activity = trip.activity ?? vehicle?.activity ?? defaultActivity();
  const terrain = nearestTerrain(trip.terrain ?? DEFAULT_TERRAIN);
  const busy = status === 'computing' || status === 'applying';
  const chosenAvoid = trip.avoid ?? defaultAvoid();
  const avoid = isMotorized(activity) ? chosenAvoid : undefined;
  const fresh = result !== null && result.signature === autoSignature(trip, activity, terrain, vehicle?.id ?? null, avoid);
  const manualStages = trip.stageIds.filter((id) => !(trip.autoRouteIds ?? []).includes(id)).length;

  const compute = () => useAutoStore.getState().start({ trip, activity, terrain, avoid, vehicle, routerUrl });
  const create = () => {
    if (result && manualStages > 0 && !window.confirm(`Remplacer les ${trip.stageIds.length} étapes actuelles par ces ${result.days.length} journées ? Vos parcours restent dans « Mes parcours ».`)) return;
    void useAutoStore.getState().apply();
  };

  return (
    <section aria-label="Itinéraire automatique" className="space-y-3 rounded-3xl bg-accent/10 p-4 ring-2 ring-accent/50">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-accent">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
          <Sparkles className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-6 font-bold">Itinéraire automatique</span>
          <span className="block text-sm text-muted">Saisissez les lieux : trajet, journées, pauses et nuits sont calculés.</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-y-3">
          {points.length === 0 ? (
            <p className="text-sm text-muted">Ajoutez le départ, les lieux où vous voulez passer, puis l’arrivée, dans l’ordre. Vous pouvez imposer une nuit à un lieu ; sinon l’application coupe les journées d’elle-même.</p>
          ) : (
            <ol aria-label="Lieux du voyage" className="space-y-1.5">
              {points.map((point, i) => (
                <WaypointRow key={point.id} trip={trip} point={point} index={i} count={points.length} />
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
            {isMotorized(activity) && (
              <div role="group" aria-label="Voies à éviter" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={chosenAvoid.tolls === true} onClick={() => update(trip.id, (t) => ({ ...t, avoid: { ...chosenAvoid, tolls: chosenAvoid.tolls !== true } }))} className={`${BUTTON} ${chosenAvoid.tolls ? ON : ''}`}>
                  Sans péages
                </button>
                <button type="button" aria-pressed={chosenAvoid.motorways === true} onClick={() => update(trip.id, (t) => ({ ...t, avoid: { ...chosenAvoid, motorways: chosenAvoid.motorways !== true } }))} className={`${BUTTON} ${chosenAvoid.motorways ? ON : ''}`}>
                  Sans autoroutes
                </button>
              </div>
            )}
            <p className="text-xs text-muted">
              Conduite max. {trip.maxHoursPerDay} h par jour · départ {trip.startTime ?? DEFAULT_START_TIME} · pauses {trip.breakMin ?? DEFAULT_BREAK_MIN} min par jour.{' '}
              {!trip.startDate && 'Sans date de départ, les heures conseillées (coucher du soleil) ne sont pas calculées. '}
              <button type="button" onClick={() => useTripsUiStore.getState().setTab('settings')} className="min-h-11 font-medium underline focus-visible:outline-2 focus-visible:outline-accent">
                Modifier dans Réglages
              </button>
            </p>
          </div>

          {!consent && points.length >= 2 && <Consent />}
          {!online && points.length >= 2 && <p className="text-sm text-muted">Hors connexion : l’itinéraire se calcule avec Internet.</p>}

          <div className="flex gap-2">
            <button type="button" disabled={points.length < 2 || !consent || !online || busy} onClick={compute} className={`${PRIMARY} flex-1`}>
              <RefreshCw className={`size-4 ${status === 'computing' ? 'animate-spin' : ''}`} aria-hidden="true" />
              {result ? 'Recalculer' : "Calculer l'itinéraire et les journées"}
            </button>
            {status === 'computing' && (
              <button type="button" onClick={() => useAutoStore.getState().cancel()} className={BUTTON}>
                Annuler
              </button>
            )}
          </div>

          {status === 'computing' && (
            <p role="status" className="text-sm text-muted">
              {progress ? progressText(progress.phase, progress.done, progress.total) : 'Démarrage…'}
            </p>
          )}
          {mine && status === 'error' && error && (
            <p role="alert" className="rounded-xl bg-[#fde68a] px-3 py-2 text-sm text-[#111827]">
              {error}
            </p>
          )}

          {result && (status === 'ready' || status === 'applying') && (
            <div className="space-y-2 border-t border-line pt-3">
              <h4 className="text-xs font-semibold tracking-wider text-muted uppercase">Proposition</h4>
              <p role="status" className="text-sm font-medium">
                {result.days.length} jour{result.days.length > 1 ? 's' : ''} · {formatDistance(result.totalM)} · ≈ {formatDuration(result.totalS)} de conduite
              </p>
              {!result.places && <p className="text-xs text-muted">Pauses et hébergements non chargés (hors connexion ou cartes injoignables) : ils sont posés sur le trajet, sans nom.</p>}
              {!result.elevation && <p className="text-xs text-muted">Relief indisponible : les durées ne comptent pas les montées.</p>}
              {!fresh && <p className="rounded-xl bg-[#fde68a] px-3 py-2 text-sm text-[#111827]">Les lieux ou les réglages ont changé depuis ce calcul : recalculez avant de créer les étapes.</p>}
              <ol aria-label="Journées proposées" className="space-y-2">
                {result.days.map((day, i) => (
                  <Day key={day.index} day={day} last={i === result.days.length - 1} />
                ))}
              </ol>
              <div className="flex gap-2">
                <button type="button" disabled={!fresh || status === 'applying'} onClick={create} className={`${PRIMARY} flex-1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  {status === 'applying' ? 'Création…' : `Créer les ${result.days.length} étape${result.days.length > 1 ? 's' : ''}`}
                </button>
                <button type="button" disabled={status === 'applying'} onClick={() => useAutoStore.getState().dismiss()} className={BUTTON}>
                  Ignorer
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
