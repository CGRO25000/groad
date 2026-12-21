import { Moon, Phone, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { POI_INFO } from '@/features/poi/poi';
import { newId } from '@/features/routes/routesStore';
import { interestPois } from './stagePois';
import { addChecklistItem, patchChecklist, suggestionsFor } from './tripEdit';
import { dayLabel } from './tripExport';
import { useTripsStore } from './tripsStore';
import { BUTTON, Block, FIELD, ICON, ON } from './tripUi';
import type { TripData } from './useTripData';
import { LIMITS, type Trip } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

// Préparatifs : liste à cocher avec suggestions selon le véhicule, et récapitulatif des hébergements de toutes les étapes.
export function TripPrepTab({ data }: { data: TripData }) {
  const { trip, plan } = data;
  const [text, setText] = useState('');
  const items = trip.checklist ?? [];
  const done = items.filter((i) => i.done).length;

  const kinds = [...new Set(plan.stages.flatMap((s) => (s.route ? [s.route.activity] : [])))].map((a) => (a === 'vtt' ? 'bike' : a === 'rando' ? 'foot' : 'fuel') as 'fuel' | 'bike' | 'foot');
  const suggestions = suggestionsFor(trip, kinds).slice(0, 8);
  const stays = plan.stages.filter((s) => s.info.lodging && (s.info.lodging.name || s.info.lodging.address || s.info.lodging.phone || s.info.lodging.ref));
  const interests = plan.stages.flatMap((s) => (s.route ? [{ stage: s, pois: interestPois(s.route) }] : [])).filter((x) => x.pois.length > 0);

  const add = (value: string) => {
    update(trip.id, (t) => addChecklistItem(t, value, newId()));
    setText('');
  };

  return (
    <div className="space-y-5">
      <Block title={items.length > 0 ? `Préparatifs (${done}/${items.length})` : 'Préparatifs'}>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add(text);
          }}
        >
          <input type="text" value={text} maxLength={LIMITS.checklistText} aria-label="Nouveau préparatif" placeholder="Ex. kit crevaison, réservations…" onChange={(e) => setText(e.target.value)} className={FIELD} />
          <button type="submit" disabled={!text.trim()} className={`${BUTTON} shrink-0 font-semibold ${ON}`}>
            <Plus className="size-4" aria-hidden="true" />
            Ajouter
          </button>
        </form>

        {items.length > 0 && (
          <ul className="space-y-1.5" aria-label="Liste de préparatifs">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-1 rounded-2xl bg-surface-2 pr-1 pl-2">
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) => {
                      // Lu tout de suite : l'enregistrement est différé et la case contrôlée est déjà revenue à son état.
                      const done = e.target.checked;
                      update(trip.id, (t) => patchChecklist(t, item.id, { done }));
                    }}
                    className="size-5 shrink-0 accent-[var(--color-accent)]"
                  />
                  <span className={`min-w-0 break-words ${item.done ? 'text-muted line-through' : ''}`}>{item.text}</span>
                </label>
                <button type="button" aria-label={`Supprimer ${item.text}`} onClick={() => update(trip.id, (t) => patchChecklist(t, item.id, null))} className={ICON}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {suggestions.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted">Suggestions</p>
            <ul className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => add(s)} className="min-h-11 rounded-full bg-surface-2 px-3 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent">
                    + {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Block>

      <Block title="Hébergements">
        {stays.length === 0 ? (
          <p className="text-sm text-muted">Aucun hébergement renseigné. Notez-les dans le détail de chaque étape (nom, adresse, téléphone, référence de réservation) : ils apparaîtront ici, dans le résumé à partager et dans l’agenda.</p>
        ) : (
          <ul className="space-y-2">
            {stays.map((stage) => {
              const stay = stage.info.lodging!;
              return (
                <li key={stage.routeId} className="space-y-0.5 rounded-2xl bg-surface-2 p-3 text-sm">
                  <div className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Nuit du jour {stage.day}
                    {stage.date && ` · ${dayLabel(stage.date)}`}
                  </div>
                  <div className="flex items-start gap-1.5 font-medium">
                    <Moon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 break-words">{stay.name || stay.address}</span>
                  </div>
                  {stay.name && stay.address && <div className="text-muted">{stay.address}</div>}
                  {stay.ref && <div className="text-muted">Référence : {stay.ref}</div>}
                  {stay.phone && (
                    <a href={phoneHref(stay.phone)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-surface px-3 font-medium focus-visible:outline-2 focus-visible:outline-accent">
                      <Phone className="size-4" aria-hidden="true" />
                      {stay.phone}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Block>

      <Block title="Points d’intérêt par jour">
        {interests.length === 0 ? (
          <p className="text-sm text-muted">Aucun point d’intérêt. Ajoutez-en dans le détail de chaque étape (lieu à voir, point de vue, source…) : ils apparaissent ici, sur la carte, dans le road book et dans le résumé à partager.</p>
        ) : (
          <ul className="space-y-2" aria-label="Points d'intérêt par jour">
            {interests.map(({ stage, pois }) => (
              <li key={stage.routeId} className="space-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
                <div className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Jour {stage.day}
                  {stage.date && ` · ${dayLabel(stage.date)}`}
                </div>
                <ul className="space-y-1">
                  {pois.map((poi) => (
                    <li key={poi.id}>
                      <span aria-hidden="true">{POI_INFO[poi.kind].glyph} </span>
                      <span className="font-medium break-words">{poi.name}</span>
                      <span className="text-muted"> · {POI_INFO[poi.kind].label}</span>
                      {poi.note && <span className="block text-muted break-words">{poi.note}</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}
