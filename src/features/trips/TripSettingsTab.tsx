import { Check, Copy, RotateCcw, Trash2, Wrench } from 'lucide-react';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { tripCurrency } from './money';
import { validDay } from './sanitize';
import { deleteTrip } from './tripDelete';
import { resetProgress } from './tripEdit';
import { TRIP_ICON_COMPONENTS, TRIP_ICON_LABEL } from './tripSymbols';
import { useTripRunStore } from './tripRunStore';
import { useTripsStore } from './tripsStore';
import { useTripsUiStore } from './tripsUiStore';
import { BUTTON, Block, CommitField, parseNumber, Segmented } from './tripUi';
import type { TripData } from './useTripData';
import { BREAK_CHOICES, CURRENCIES, DEFAULT_BREAK_MIN, DEFAULT_START_TIME, LIMITS, MAX_HOURS_CHOICES, MAX_HOURS_RANGE, TRIP_COLORS, TRIP_ICONS, type Currency, type Trip } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

// Tous les réglages d'un voyage : dates, rythme, véhicule, participants, carburant, et actions sur le voyage entier.
export function TripSettingsTab({ data, onDeleted }: { data: TripData; onDeleted: () => void }) {
  const { trip, vehicle, vehicles } = data;
  const started = trip.startedAt !== undefined || trip.stageIds.some((id) => trip.stageInfo?.[id]?.done);
  const patch = (change: Partial<Trip>) => update(trip.id, (t) => ({ ...t, ...change }));
  const hours = trip.maxHoursPerDay;
  const choices = (MAX_HOURS_CHOICES as readonly number[]).map((h) => ({ id: h, label: `${h} h` }));

  return (
    <div className="space-y-5">
      <Block>
        <CommitField label="Nom du voyage" maxLength={LIMITS.name} value={trip.name} onCommit={(v) => v.trim() && patch({ name: v.trim() })} />
        <CommitField label="Description" multiline maxLength={LIMITS.description} value={trip.description ?? ''} placeholder="Région, but du voyage, participants…" onCommit={(v) => patch({ description: v.trim() || undefined })} />
      </Block>

      <Block title="Symbole et couleur">
        <div role="radiogroup" aria-label="Symbole du voyage" className="flex flex-wrap gap-2">
          {TRIP_ICONS.map((id) => {
            const Icon = TRIP_ICON_COMPONENTS[id];
            const on = (trip.icon ?? 'route') === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={TRIP_ICON_LABEL[id]}
                title={TRIP_ICON_LABEL[id]}
                onClick={() => patch({ icon: id === 'route' ? undefined : id })}
                className={`grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent ${on ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                <Icon className="size-5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <div role="radiogroup" aria-label="Couleur du voyage" className="flex flex-wrap gap-2">
          {[{ id: undefined, label: 'Couleur par défaut' }, ...TRIP_COLORS].map((color) => {
            const on = trip.color === color.id;
            return (
              <button
                key={color.label}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={color.label}
                title={color.label}
                onClick={() => patch({ color: color.id })}
                className={`grid size-11 place-items-center rounded-full text-white focus-visible:outline-2 focus-visible:outline-accent ${color.id ? '' : 'bg-accent text-accent-fg'} ${on ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface' : ''}`}
                style={color.id ? { background: color.id } : undefined}
              >
                {on && <Check className="size-5" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </Block>

      <Block title="Calendrier">
        <div className="grid grid-cols-2 gap-3">
          <CommitField label="Premier jour" type="date" value={trip.startDate ?? ''} onCommit={(v) => patch({ startDate: validDay(v) ? v : undefined })} />
          <CommitField label="Heure de départ" type="time" value={trip.startTime ?? ''} onCommit={(v) => patch({ startTime: v || undefined })} />
        </div>
        <p className="text-xs text-muted">Sans heure, les étapes partent à {DEFAULT_START_TIME}. Avec une date, chaque étape reçoit son jour, ses horaires et l’heure du coucher du soleil ; le voyage peut aussi être ajouté à votre agenda.</p>
      </Block>

      <Block title="Rythme">
        <div className="space-y-1 text-sm">
          <span className="font-medium">Conduite maximale par jour</span>
          <Segmented label="Conduite maximale par jour" value={hours} options={choices} onChange={(maxHoursPerDay) => patch({ maxHoursPerDay })} />
        </div>
        <CommitField
          label={`Ou une autre durée, en heures (${MAX_HOURS_RANGE.min} à ${MAX_HOURS_RANGE.max})`}
          inputMode="numeric"
          value={String(hours)}
          onCommit={(v) => {
            const n = parseNumber(v);
            if (n !== null && n >= MAX_HOURS_RANGE.min && n <= MAX_HOURS_RANGE.max) patch({ maxHoursPerDay: Math.round(n) });
          }}
        />
        <div className="space-y-1 text-sm">
          <span className="font-medium">Pauses par jour (repas, photos…)</span>
          <Segmented
            label="Pauses par jour"
            value={trip.breakMin ?? DEFAULT_BREAK_MIN}
            options={BREAK_CHOICES.map((m) => ({ id: m as number, label: m === 0 ? 'Aucune' : `${m} min` }))}
            onChange={(breakMin) => patch({ breakMin })}
          />
        </div>
      </Block>

      <Block title="Véhicule et participants">
        {vehicles.length === 0 ? (
          <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-sm">
            <p className="text-muted">Aucun véhicule dans le garage. Avec sa consommation, le voyage estime le carburant, les pleins et le budget.</p>
            <button type="button" onClick={() => useUiStore.getState().togglePanel('garage')} className={`${BUTTON} w-full`}>
              <Wrench className="size-4" aria-hidden="true" />
              Ouvrir le garage
            </button>
          </div>
        ) : (
          <>
            <Segmented
              label="Véhicule du voyage"
              value={trip.vehicleId ?? 'auto'}
              options={[{ id: 'auto', label: 'Automatique' }, ...vehicles.map((v) => ({ id: v.id, label: v.name }))]}
              onChange={(id) => patch({ vehicleId: id === 'auto' ? undefined : id })}
            />
            <p className="text-xs text-muted">
              {vehicle
                ? vehicle.tankL && vehicle.consumption
                  ? `${vehicle.name} : réservoir ${vehicle.tankL} L, ${vehicle.consumption} L/100 km.`
                  : `${vehicle.name} : renseignez réservoir et consommation dans le garage pour estimer le carburant.`
                : 'Aucun véhicule ne correspond.'}
            </p>
          </>
        )}
        <CommitField label="Nombre de participants (partage des frais)" inputMode="numeric" value={trip.riders ? String(trip.riders) : ''} placeholder="1" onCommit={(v) => {
          const n = parseNumber(v);
          patch({ riders: n !== null && n >= 1 && n <= LIMITS.riders ? Math.round(n) : undefined });
        }} />
      </Block>

      <Block title="Carburant et budget">
        <div className="space-y-1 text-sm">
          <span className="font-medium">Devise</span>
          <Segmented label="Devise" value={tripCurrency(trip)} options={CURRENCIES.map((c) => ({ id: c as Currency, label: c }))} onChange={(currency) => patch({ currency })} />
        </div>
        <CommitField
          label={`Prix du carburant (${tripCurrency(trip)} par litre)`}
          inputMode="decimal"
          value={trip.fuelPrice ? String(trip.fuelPrice) : ''}
          placeholder="1.85"
          onCommit={(v) => {
            const n = parseNumber(v);
            patch({ fuelPrice: n !== null && n > 0 && n <= 100 ? Math.round(n * 1000) / 1000 : undefined });
          }}
        />
      </Block>

      <Block title="Ce voyage">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              void useTripsStore
                .getState()
                .duplicate(trip.id)
                .then((id) => {
                  if (!id) return;
                  useTripsUiStore.getState().open(id, 'settings');
                  useToastStore.getState().push({ kind: 'success', message: 'Copie créée : modifiez ses dates et ses étapes.' });
                })
            }
            className={BUTTON}
          >
            <Copy className="size-4" aria-hidden="true" />
            Dupliquer
          </button>
          <button
            type="button"
            disabled={!started}
            onClick={() => {
              if (!window.confirm('Remettre le voyage à zéro ? Les étapes seront décochées ; les traces associées sont conservées.')) return;
              if (useTripRunStore.getState().tripId === trip.id) useTripRunStore.getState().end();
              update(trip.id, resetProgress);
            }}
            className={BUTTON}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Remettre à zéro
          </button>
        </div>
        <button
          type="button"
          onClick={() => void deleteTrip(trip).then(onDeleted)}
          className={`${BUTTON} w-full text-danger`}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Supprimer le voyage
        </button>
      </Block>
    </div>
  );
}
