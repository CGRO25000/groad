import { ArrowDown, ArrowUp, Check, ChevronDown, Coffee, Fuel, MapPin, Moon, Play, Plus, Sunset, TriangleAlert, Utensils, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { RatingBadge } from '@/features/analysis/EventList';
import { showRoute, startNewRoute } from '@/features/routes/routeActions';
import { formatDate, formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { BREAK_ID } from './autoPlan';
import { tripCurrency } from './money';
import { clock, type StagePlan } from './plan';
import { interestPois, namesOf } from './stagePois';
import { TripAutoSection } from './TripAutoSection';
import { TripStagePois } from './TripStagePois';
import { addStage, moveStage, removeStage, withStage } from './tripEdit';
import { dayLabel } from './tripExport';
import { dayColor } from './tripMapStore';
import { launchTrip, linkTrack, setStageDone } from './tripRun';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { BUTTON, CommitField, DONE, FIELD, Metric, ON, parseNumber, PRIMARY, Segmented, ICON } from './tripUi';
import type { TripData } from './useTripData';
import { LIMITS, type Lodging, type StageInfo, type Trip } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const sameDay = (a: Date, ms: number) => {
  const b = new Date(ms);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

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
    return <p className="text-xs text-muted">{stage.date ? 'Aucune trace enregistrée ce jour-là.' : 'Aucune trace enregistrée.'} Enregistrez votre sortie : elle pourra être associée à l’étape pour comparer le réel à l’estimé.</p>;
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

function StageDetails({ data, stage, last }: { data: TripData; stage: StagePlan; last: boolean }) {
  const { trip } = data;
  const info = stage.info;
  const patch = (change: Partial<StageInfo>) => update(trip.id, (t) => withStage(t, stage.routeId, change));
  const stay: Lodging = info.lodging ?? { name: '' };
  const setStay = (field: keyof Lodging, value: string) => {
    const { auto: _auto, ...kept } = stay;
    const next: Lodging = { ...kept, [field]: value.trim() };
    const empty = !next.name && !next.address && !next.phone && !next.ref;
    patch({ lodging: empty ? undefined : next });
  };
  const money = (field: 'lodgingCost' | 'otherCost') => (value: string) => {
    const n = parseNumber(value);
    patch({ [field]: n !== null && n >= 0 ? Math.round(n * 100) / 100 : undefined });
  };

  return (
    <div className="space-y-3 border-t border-line pt-3 [&_input]:bg-surface [&_select]:bg-surface [&_textarea]:bg-surface [&_[role=radio][aria-checked=false]]:bg-surface">
      <CommitField label={`Départ (par défaut ${trip.startTime ?? '08:30'})`} type="time" value={info.startTime ?? ''} onCommit={(v) => patch({ startTime: v || undefined, autoStart: undefined })} />
      {!last && (
        <div className="space-y-1 text-sm">
          <span className="font-medium">Jours de repos après l’étape</span>
          <Segmented
            label="Jours de repos après l’étape"
            value={info.restAfter ?? 0}
            options={[0, 1, 2, 3].map((n) => ({ id: n, label: n === 0 ? 'Aucun' : `${n} jour${n > 1 ? 's' : ''}` }))}
            onChange={(restAfter) => patch({ restAfter })}
          />
        </div>
      )}
      <TripStagePois trip={trip} stage={stage} />
      <CommitField label="Hébergement" value={stay.name} maxLength={LIMITS.lodging} placeholder="Hôtel, gîte, camping…" onCommit={(v) => setStay('name', v)} />
      <CommitField label="Adresse" value={stay.address ?? ''} maxLength={200} onCommit={(v) => setStay('address', v)} />
      <div className="grid grid-cols-2 gap-3">
        <CommitField label="Téléphone" type="tel" value={stay.phone ?? ''} maxLength={40} onCommit={(v) => setStay('phone', v)} />
        <CommitField label="Référence" value={stay.ref ?? ''} maxLength={60} onCommit={(v) => setStay('ref', v)} />
        <CommitField label={`Coût de la nuit (${tripCurrency(trip)})`} inputMode="decimal" value={info.lodgingCost ? String(info.lodgingCost) : ''} onCommit={money('lodgingCost')} />
        <CommitField label={`Autres frais (${tripCurrency(trip)})`} inputMode="decimal" value={info.otherCost ? String(info.otherCost) : ''} onCommit={money('otherCost')} />
      </div>
      <CommitField label="Notes de l’étape" multiline maxLength={LIMITS.note} value={info.note ?? ''} placeholder="Points d’attention, réservations, idées de visite…" onCommit={(v) => patch({ note: v.trim() || undefined })} />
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
  // Pauses et nuit proposées par l'itinéraire automatique, posées sur le parcours de l'étape.
  const stops = (route?.pois ?? []).filter((p) => p.id.startsWith(`${BREAK_ID}-`));
  const interest = route ? interestPois(route) : [];
  const color = dayColor(stage.day);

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
            <button type="button" aria-expanded={open} aria-label={`Détails de l'étape ${stage.day}`} onClick={() => setOpen(!open)} className={`${BUTTON} flex-1 bg-surface! px-2`}>
              <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              Détails
            </button>
          </div>
        )}

        {(lodging?.name || stage.info.restAfter || stage.info.note || stage.actual || stops.length > 0 || interest.length > 0) && !open && (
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
            {stage.info.restAfter ? <li>Puis {stage.info.restAfter} jour{stage.info.restAfter > 1 ? 's' : ''} de repos.</li> : null}
            {stage.info.note && <li className="line-clamp-2">{stage.info.note}</li>}
            {stage.actual && (
              <li>
                Réalisé : {formatDistance(stage.actual.distanceM)} en {formatDuration(stage.actual.movingS)} de route.
              </li>
            )}
          </ul>
        )}
        {route && !lodging?.name && !last && stage.lodgings === 0 && !open && <p className="text-xs text-muted">Aucun hébergement noté.</p>}
        {open && route && <StageDetails data={data} stage={stage} last={last} />}
      </div>
    </li>
  );
}

// Étapes du voyage : ordre, jour et horaires, avertissements, lancement, suivi et réglages de chaque étape.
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
