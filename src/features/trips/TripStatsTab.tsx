import { Check } from 'lucide-react';
import { RATING_LABEL, RATING_ORDER } from '@/features/analysis/types';
import { POI_INFO, POI_KINDS } from '@/features/poi/poi';
import { SurfaceBar } from '@/features/routes/SurfaceBar';
import { formatDistance, formatDuration, formatElevation, formatSpeedKmh } from '@/lib/format';
import { formatMoney, tripCurrency } from './money';
import { dayLabel } from './tripExport';
import { dayColor } from './tripMapStore';
import { TripDifficulty } from './TripDifficulty';
import { withStage } from './tripEdit';
import { useTripsStore } from './tripsStore';
import { Block, CommitField, Metric, parseNumber } from './tripUi';
import type { TripData } from './useTripData';

const setCost = (tripId: string, routeId: string, field: 'lodgingCost' | 'otherCost', value: string) => {
  const n = parseNumber(value);
  void useTripsStore.getState().update(tripId, (t) => withStage(t, routeId, { [field]: n !== null && n >= 0 ? Math.round(n * 100) / 100 : undefined }));
};

// Statistiques du voyage : prévues d'après les parcours, puis réelles d'après les traces des étapes faites.
export function TripStatsTab({ data }: { data: TripData }) {
  const { trip, plan, summary, vehicle } = data;
  const stages = plan.stages.filter((s) => s.route);
  if (stages.length === 0) return <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Ajoutez des étapes pour voir les statistiques du voyage.</p>;

  const maxKm = Math.max(...stages.map((s) => s.distanceM));
  const limitS = trip.maxHoursPerDay * 3600;
  const { budget, progress, actual } = summary;
  const started = progress.done > 0 || trip.startedAt !== undefined;
  const hasBudget = budget.total > 0;
  const services = POI_KINDS.filter((k) => (summary.pois[k] ?? 0) > 0);

  return (
    <div className="space-y-5">
      {started && (
        <Block title="Avancement">
          <div role="progressbar" aria-label="Avancement du voyage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)} className="h-2.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, Math.round(progress.ratio * 100))}%` }} />
          </div>
          <p className="text-sm">
            {progress.done} étape{progress.done > 1 ? 's' : ''} sur {progress.total} · {formatDistance(progress.distanceDoneM)} sur {formatDistance(summary.distanceM)}
          </p>
        </Block>
      )}

      <Block title="En bref (prévu)">
        <div className="grid grid-cols-3 gap-x-2 gap-y-3 rounded-2xl bg-surface-2 p-3">
          <Metric label="Étapes" value={String(plan.days)} />
          <Metric label={plan.restDays > 0 ? `Jours (dont ${plan.restDays} repos)` : 'Jours'} value={String(plan.calendarDays)} />
          <Metric label="Distance" value={formatDistance(summary.distanceM)} />
          <Metric label="Conduite ≈" value={formatDuration(summary.durationS)} />
          <Metric label="Dénivelé +" value={summary.ascentM === null ? '—' : formatElevation(summary.ascentM)} />
          <Metric label="Dénivelé −" value={summary.descentM === null ? '—' : formatElevation(summary.descentM)} />
          <Metric label="Altitude max" value={summary.maxEleM === null ? '—' : formatElevation(summary.maxEleM)} />
          <Metric label="Moyenne par jour" value={formatDistance(summary.avgDistanceM)} />
          <Metric label="Plus longue étape" value={summary.longest ? formatDistance(summary.longest.distanceM) : '—'} />
        </div>
        {plan.endDate && trip.startDate && (
          <p className="text-xs text-muted">
            Du {dayLabel(new Date(`${trip.startDate}T12:00:00`))} au {dayLabel(plan.endDate)}
          </p>
        )}
      </Block>

      <Block title="Jour par jour">
        <ul className="space-y-2" aria-label="Distance par jour">
          {stages.map((stage) => {
            const over = stage.durationS > limitS;
            return (
              <li key={stage.routeId} className="space-y-0.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1 font-medium">
                    Jour {stage.day}
                    {stage.done && (
                      <>
                        <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
                        <span className="sr-only">faite</span>
                      </>
                    )}
                  </span>
                  <span className="tabular-nums">
                    {formatDistance(stage.distanceM)} · ≈ {formatDuration(stage.durationS)}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full" style={{ width: `${maxKm > 0 ? Math.max(3, (stage.distanceM / maxKm) * 100) : 0}%`, background: dayColor(stage.day) }} />
                </div>
                {over && <p className="text-[11px] text-danger">Plus de {trip.maxHoursPerDay} h de conduite visées.</p>}
              </li>
            );
          })}
        </ul>
      </Block>

      <TripDifficulty plan={plan} />

      <Block title="Terrain et difficulté">
        {summary.split ? <SurfaceBar split={summary.split} /> : <p className="text-sm text-muted">Types de voie inconnus : les parcours n’ont pas été calculés sur le réseau.</p>}
        {summary.terrainShare !== null && <p className="text-sm">{Math.round(summary.terrainShare * 100)} % de terrain (hors route et pavés).</p>}
        <ul className="flex flex-wrap gap-1.5" aria-label="Difficulté des étapes">
          {RATING_ORDER.filter((r) => summary.ratings[r] > 0).map((r) => (
            <li key={r} className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium">
              {RATING_LABEL[r]} × {summary.ratings[r]}
            </li>
          ))}
        </ul>
        {summary.alerts > 0 && <p className="text-sm">{summary.alerts} passage{summary.alerts > 1 ? 's' : ''} à surveiller (difficile ou réglementé) sur l’ensemble.</p>}
      </Block>

      {services.length > 0 && (
        <Block title="Points d’intérêt sur les étapes">
          <ul className="flex flex-wrap gap-1.5">
            {services.map((k) => (
              <li key={k} className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium">
                <span aria-hidden="true">{POI_INFO[k].glyph} </span>
                {POI_INFO[k].label} × {summary.pois[k]}
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Carburant et budget">
        {budget.fuelL !== null ? (
          <p className="text-sm">
            {vehicle?.name} : ≈ {budget.fuelL.toFixed(budget.fuelL < 10 ? 1 : 0).replace('.', ',')} L sur le voyage
            {summary.fuelStops > 0 ? `, ${summary.fuelStops} ravitaillement${summary.fuelStops > 1 ? 's' : ''} en route (plein chaque soir supposé)` : ' (plein chaque soir supposé)'}.
          </p>
        ) : (
          <p className="text-sm text-muted">Carburant non estimé : choisissez un véhicule avec réservoir et consommation dans Réglages.</p>
        )}
        {hasBudget ? (
          <dl className="space-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
            {(
              [
                ['Carburant', budget.fuel],
                ['Hébergements', budget.lodging],
                ['Autres frais', budget.other],
              ] as const
            )
              .filter(([, v]) => v !== null && v > 0)
              .map(([label, value]) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt className="text-muted">{label}</dt>
                  <dd className="tabular-nums">{formatMoney(value!, budget.currency)}</dd>
                </div>
              ))}
            <div className="flex justify-between gap-2 border-t border-line pt-1 font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatMoney(budget.total, budget.currency)}</dd>
            </div>
            {budget.perRider !== null && (
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Par personne ({trip.riders})</dt>
                <dd className="tabular-nums">{formatMoney(budget.perRider, budget.currency)}</dd>
              </div>
            )}
            {budget.perDay !== null && (
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Par jour</dt>
                <dd className="tabular-nums">{formatMoney(budget.perDay, budget.currency)}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted">Saisissez le prix du carburant (Réglages) et les frais de chaque étape (ci-dessous) pour obtenir le budget.</p>
        )}
        <details className="rounded-2xl bg-surface-2">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">Frais par étape</summary>
          <ul className="space-y-3 px-3 pb-3">
            {stages.map((stage) => (
              <li key={stage.routeId} className="grid grid-cols-2 gap-3">
                <CommitField label={`Nuit du jour ${stage.day} (${tripCurrency(trip)})`} inputMode="decimal" value={stage.info.lodgingCost ? String(stage.info.lodgingCost) : ''} onCommit={(v) => setCost(trip.id, stage.routeId, 'lodgingCost', v)} />
                <CommitField label={`Autres frais du jour ${stage.day}`} inputMode="decimal" value={stage.info.otherCost ? String(stage.info.otherCost) : ''} onCommit={(v) => setCost(trip.id, stage.routeId, 'otherCost', v)} />
              </li>
            ))}
          </ul>
        </details>
      </Block>

      <Block title="Réalisé">
        {actual ? (
          <>
            <div className="grid grid-cols-3 gap-x-2 gap-y-3 rounded-2xl bg-surface-2 p-3">
              <Metric label="Distance" value={formatDistance(actual.distanceM)} />
              <Metric label="En mouvement" value={formatDuration(actual.movingS)} />
              <Metric label="Dénivelé +" value={actual.ascentM === null ? '—' : formatElevation(actual.ascentM)} />
              <Metric label="Vitesse moy." value={actual.avgSpeedMs === null ? '—' : `${formatSpeedKmh(actual.avgSpeedMs)} km/h`} />
              <Metric label="Vitesse max" value={`${formatSpeedKmh(actual.maxSpeedMs)} km/h`} />
              <Metric label="Traces" value={String(actual.tracks)} />
            </div>
            {summary.pace !== null && (
              <p className="text-sm">
                {Math.abs(summary.pace - 1) < 0.05 ? 'Vous roulez au rythme estimé.' : summary.pace < 1 ? `Vous roulez environ ${Math.round((1 - summary.pace) * 100)} % plus vite que l’estimation.` : `Vous roulez environ ${Math.round((summary.pace - 1) * 100)} % plus lentement que l’estimation : prévoyez plus de temps.`}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">Pas encore de trace associée. Enregistrez vos sorties puis associez-les à l’étape (Étapes › Détails) : le réel sera comparé à l’estimé.</p>
        )}
      </Block>
    </div>
  );
}
