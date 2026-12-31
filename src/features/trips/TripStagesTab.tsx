import { ArrowDown, ArrowUp, BedDouble, Check, ChevronDown, Coffee, Fuel, MapPin, Moon, Play, Plus, Sunset, TriangleAlert, Utensils, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { RatingBadge } from '@/features/analysis/EventList';
import { showRoute, startNewRoute } from '@/features/routes/routeActions';
import { formatDate, formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { BREAK_ID } from './autoPlan';
import { clock, type StagePlan } from './plan';
import { interestPois, namesOf } from './stagePois';
import { TripAutoSection } from './TripAutoSection';
import { TripStagePois } from './TripStagePois';
import { TripSubSteps } from './TripSubSteps';
import { addStage, moveStage, removeStage, withStage } from './tripEdit';
import { dayLabel } from './tripExport';
import { dayColor } from './tripMapStore';
import { launchTrip, linkTrack, setStageDone } from './tripRun';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { BUTTON, CommitField, DONE, FIELD, Metric, ON, PRIMARY, ICON } from './tripUi';
import type { TripData } from './useTripData';
import { LIMITS, type StageInfo, type Trip } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const sameDay = (a: Date, ms: number) => {
  const b = new Date(ms);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

// Jours de repos après l'étape : un toucher passe au nombre suivant (aucun, 1, 2, 3), puis revient à aucun.
const REST_CYCLE = 4;

function Tracks({ data, stage }: { data: TripData; stage: StagePlan }) {
  const { trip, tracks } = data;
  const linked = new Set(stage.info.trackIds ?? []);
  // Les traces du jour de l'étape d'abord ; sans date, les plus récentes.
  const shown = useMemo(() => {
    const day = stage.date;
    const candidates = day ? tracks.filter((t) => sameDay(day, t.startedAt)) : tracks.slice(0, 6);
    const extra = tracks.filter((t) => linked.has(t.id) && !candidates.includes(t));
    return [...extra, ...candidates].slice(0, 8);
  }, [tracks, stage.date, stage.info.trackIds]);

  if (shown.length === 0) {
    return <p className="text-xs text-muted">{stage.date ? 'Aucune trace enregistrée ce jour-là.' : 'Aucune trace enregistrée.'}</p>;
  }
  return (
    <ul className="space-y-1.5">
      {shown.map((track) => (
        <li key={track.id}>
          <button
            type="button"
            aria-pressed={linked.has(track.id)}
            onClick={() => void linkTrack(trip.id, stage.routeId, track.id, !linked.has(track.id))}
            className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent ${linked.has(track.id) ? 'bg-accent text-accent-fg' : 'bg-surface'}`}
          >
            <Check className={`size-4 shrink-0 ${linked.has(track.id) ? '' : 'opacity-0'}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{track.name}</span>
            <span className={`shrink-0 text-xs tabular-nums ${linked.has(track.id) ? '' : 'text-muted'}`}>
              {formatDistance(track.stats.distanceM)} · {formatDate(track.startedAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Détail d'une étape : ses notes, et les traces enregistrées pendant l'étape. Les lieux se gèrent dans les sous-étapes.
function StageDetails({ data, stage, auto }: { data: TripData; stage: StagePlan; auto: boolean }) {
  const { trip } = data;
  const patch = (change: Partial<StageInfo>) => update(trip.id, (t) => withStage(t, stage.routeId, change));

  return (
    <div className="space-y-3 border-t border-line pt-3 [&_input]:bg-surface [&_select]:bg-surface [&_textarea]:bg-surface">
      <CommitField label="Notes de l’étape" multiline maxLength={LIMITS.note} value={stage.info.note ?? ''} placeholder="Points d’attention, réservations, idées de visite…" onCommit={(v) => patch({ note: v.trim() || undefined })} />
      {!auto && <TripStagePois trip={trip} stage={stage} />}
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Traces enregistrées pour cette étape</p>
        <Tracks data={data} stage={stage} />
      </div>
    </div>
  );
}

function StageCard({ data, index }: { data: TripData; index: number }) {
  const { trip, plan } = data;
  const stage = plan.stages[index];
  const open = useTripsUiStore((s) => s.stageOpen === stage.routeId);
  const setOpen = (value: boolean) => useTripsUiStore.getState().setStageOpen(value ? stage.routeId : null);
  const route = stage.route;
  const last = index === plan.stages.length - 1;
  const lodging = stage.info.lodging;
  const done = stage.done;
  // Étape calculée par l'itinéraire automatique : ses lieux sont des sous-étapes que l'on déplace et supprime, le trajet se recalcule.
  const auto = route !== null && (trip.waypoints?.length ?? 0) >= 2 && (trip.autoRouteIds ?? []).includes(stage.routeId) && plan.stages.every((s) => s.route !== null);
  // Pauses et nuit proposées par l'itinéraire automatique, posées sur le parcours de l'étape.
  const stops = (route?.pois ?? []).filter((p) => p.id.startsWith(`${BREAK_ID}-`));
  const interest = route ? interestPois(route) : [];
  const color = dayColor(stage.day);
  const rest = stage.info.restAfter ?? 0;

  return (
    <li className="overflow-hidden rounded-2xl bg-surface-2 shadow-sm ring-1 ring-line" style={{ borderLeft: `6px solid ${color}` }}>
      <div className="flex items-center gap-3 px-3 py-2.5" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-xl font-bold text-[#111827]" style={{ boxShadow: `0 0 0 3px ${color}` }}>
          {stage.day}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold tracking-wide text-fg/80 uppercase">
            Jour {stage.day}
            {stage.date && ` · ${dayLabel(stage.date)}`}
            {done && ' · faite'}
          </div>
          {route ? (
            <button type="button" onClick={() => showRoute(route)} className="flex min-h-11 w-full items-center text-left text-base leading-5 font-semibold break-words focus-visible:outline-2 focus-visible:outline-accent">
              {route.name}
            </button>
          ) : (
            <div className="font-medium text-danger">Parcours supprimé</div>
          )}
        </div>
      </div>

      <div className="space-y-2.5 p-3">
        {route && (
          <div className="grid grid-cols-4 gap-x-2 rounded-xl bg-surface p-2.5">
            <Metric label="Distance" value={formatDistance(stage.distanceM)} />
            <Metric label="Durée ≈" value={formatDuration(stage.durationS)} />
            <Metric label="Dénivelé +" value={stage.ascentM === null ? '—' : formatElevation(stage.ascentM)} />
            {stage.rating ? (
              <div className="min-w-0">
                <div className="leading-5">
                  <RatingBadge rating={stage.rating} activity={route.activity} />
                </div>
                <div className="text-[11px] tracking-wide text-muted uppercase">Difficulté</div>
              </div>
            ) : (
              <Metric label="Difficulté" value="—" />
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {stage.departure && stage.arrival && (
            <div className="flex items-center gap-x-2 text-sm font-medium tabular-nums">
              <span>
                {clock(stage.departure)} → {clock(stage.arrival)}
              </span>
              {stage.sunset && (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-muted">
                  <Sunset className="size-3.5" aria-hidden="true" />
                  {clock(stage.sunset)}
                </span>
              )}
            </div>
          )}
          <div className="ml-auto flex shrink-0 gap-1">
            {!last && (
              <button
                type="button"
                aria-label={`Jours de repos après l'étape ${stage.day} : ${rest === 0 ? 'aucun' : rest}`}
                title="Jours de repos après l'étape"
                onClick={() => update(trip.id, (t) => withStage(t, stage.routeId, { restAfter: (rest + 1) % REST_CYCLE }))}
                className={`flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent ${rest > 0 ? ON : ''}`}
              >
                <BedDouble className="size-4" aria-hidden="true" />
                {rest > 0 ? `${rest} j` : 'Repos'}
              </button>
            )}
            <button type="button" aria-label="Monter l'étape" disabled={index === 0} onClick={() => update(trip.id, (t) => moveStage(t, index, -1))} className={ICON}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label="Descendre l'étape" disabled={last} onClick={() => update(trip.id, (t) => moveStage(t, index, 1))} className={ICON}>
              <ArrowDown className="size-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label="Retirer l'étape" onClick={() => update(trip.id, (t) => removeStage(t, stage.routeId))} className={ICON}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {stage.warnings.map((w) => (
          <p key={w} className="flex gap-1.5 rounded-xl bg-[#fde68a] px-2.5 py-1.5 text-xs text-[#111827]">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {w}
          </p>
        ))}

        {auto && route && <TripSubSteps data={data} index={index} />}

        {route && (
          <div className="flex gap-1.5">
            <button type="button" aria-label={`Lancer l'étape ${stage.day}`} onClick={() => void launchTrip(trip.id, index)} className={`${PRIMARY} flex-1 px-2`}>
              <Play className="size-4 fill-current" aria-hidden="true" />
              Lancer
            </button>
            <button
              type="button"
              aria-pressed={done}
              aria-label={`Étape ${stage.day} faite`}
              onClick={() => void setStageDone(trip.id, stage.routeId, !done)}
              className={`${BUTTON} flex-1 px-2 ${done ? DONE : 'bg-surface!'}`}
            >
              <Check className="size-4" aria-hidden="true" />
              Faite
            </button>
            <button type="button" aria-expanded={open} aria-label={`Détails de l'étape ${stage.day} : notes`} onClick={() => setOpen(!open)} className={`${BUTTON} flex-1 bg-surface! px-2`}>
              <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              Notes
            </button>
          </div>
        )}

        {!auto && (lodging?.name || stage.info.note || stage.actual || stops.length > 0 || interest.length > 0) && !open && (
          <ul className="space-y-0.5 text-xs text-muted">
            {lodging && (lodging.name || lodging.address) && (
              <li className="flex items-center gap-1.5">
                <Moon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{[lodging.name, lodging.address].filter(Boolean).join(' · ')}</span>
              </li>
            )}
            {stops.map((poi) => (
              <li key={poi.id} className="flex items-start gap-1.5">
                {poi.kind === 'fuel' ? <Fuel className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : poi.kind === 'food' ? <Utensils className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <Coffee className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
                <span className="min-w-0 break-words">{[poi.name, poi.note].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
            {interest.length > 0 && (
              <li className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  {interest.length} point{interest.length > 1 ? 's' : ''} d’intérêt : {namesOf(interest)}
                </span>
              </li>
            )}
            {stage.info.note && <li className="line-clamp-2">{stage.info.note}</li>}
            {stage.actual && (
              <li>
                Réalisé : {formatDistance(stage.actual.distanceM)} en {formatDuration(stage.actual.movingS)} de route.
              </li>
            )}
          </ul>
        )}
        {auto && !open && stage.info.note && <p className="line-clamp-2 text-xs text-muted">{stage.info.note}</p>}
        {auto && !open && stage.actual && (
          <p className="text-xs text-muted">
            Réalisé : {formatDistance(stage.actual.distanceM)} en {formatDuration(stage.actual.movingS)} de route.
          </p>
        )}
        {open && route && <StageDetails data={data} stage={stage} auto={auto} />}
      </div>
    </li>
  );
}

// Étapes du voyage : l'arborescence (étapes, puis sous-étapes), les horaires, les avertissements, le lancement et le suivi.
export function TripStagesTab({ data }: { data: TripData }) {
  const { trip, plan, routes } = data;
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const available = routes.filter((r) => !trip.stageIds.includes(r.id) && r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const spare = routes.filter((r) => !trip.stageIds.includes(r.id)).length;

  return (
    <div className="space-y-3">
      <TripAutoSection data={data} />
      {plan.stages.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Aucune étape. Calculez-les avec l’itinéraire automatique ci-dessus, ou ajoutez vos parcours existants : un par jour, dans l’ordre.</p>
      ) : (
        <ol className="space-y-2" aria-label="Étapes du voyage">
          {plan.stages.map((stage, i) => (
            <StageCard key={stage.routeId} data={data} index={i} />
          ))}
        </ol>
      )}

      <div className="space-y-2">
        <button type="button" aria-expanded={adding} onClick={() => setAdding((v) => !v)} className={`${BUTTON} w-full ${adding ? ON : ''}`}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter une étape
        </button>
        {adding &&
          (spare === 0 ? (
            <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-sm">
              <p className="text-muted">Tous vos parcours sont déjà dans ce voyage, ou vous n’en avez pas encore.</p>
              <button
                type="button"
                onClick={() => {
                  useUiStore.getState().closePanel();
                  startNewRoute();
                }}
                className={`${PRIMARY} w-full`}
              >
                Créer un parcours
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {spare > 6 && <input type="search" aria-label="Chercher un parcours" placeholder="Chercher un parcours" value={query} onChange={(e) => setQuery(e.target.value)} className={FIELD} />}
              {available.length === 0 && <p className="text-sm text-muted">Aucun résultat.</p>}
              <ul className="space-y-1.5">
                {available.map((route) => (
                  <li key={route.id}>
                    <button
                      type="button"
                      onClick={() => update(trip.id, (t) => addStage(t, route.id))}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl bg-surface-2 px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="min-w-0 truncate font-medium">{route.name}</span>
                      <span className="shrink-0 text-muted tabular-nums">{formatDistance(route.stats.distanceM)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </div>
  );
}
