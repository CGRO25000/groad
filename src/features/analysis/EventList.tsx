import { ChevronDown, ChevronUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fitPoints } from '@/features/map/camera';
import { applyShift } from '@/features/calibration/calibration';
import { useRatingShift } from '@/features/calibration/useCalibration';
import type { Activity } from '@/features/routes/types';
import { formatDistance } from '@/lib/format';
import { groupEvents, type EventGroup } from './events';
import { useEventsStore } from './eventsStore';
import { KIND_INFO, RATING_LABEL, type Level, type Rating, type TraceEvent } from './types';

export const LEVEL_COLOR: Record<Level, string> = { 1: '#eab308', 2: '#f97316', 3: '#dc2626' };

// Fonds assez foncés pour le texte blanc (contraste d'au moins 4,5:1).
export const RATING_STYLE: Record<Rating, string> = {
  easy: '#15803d',
  medium: '#a16207',
  hard: '#c2410c',
  extreme: '#b91c1c',
};

// Avec `activity`, la note brute est ajustée d'après les retours de l'utilisateur pour ce véhicule.
export function RatingBadge({ rating, activity }: { rating: Rating; activity?: Activity }) {
  const shift = useRatingShift(activity);
  const shown = applyShift(rating, shift);
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
      style={{ background: RATING_STYLE[shown] }}
      title={shift !== 0 ? `Estimation brute : ${RATING_LABEL[rating]}, ajustée d'après vos retours` : undefined}
    >
      {RATING_LABEL[shown]}
    </span>
  );
}

function Marker({ event }: { event: TraceEvent }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-xs font-bold text-[#111827]"
      style={{ boxShadow: `0 0 0 2.5px ${LEVEL_COLOR[event.level]}` }}
    >
      {KIND_INFO[event.kind].glyph}
    </span>
  );
}

function Row({ event, events, panel, label }: { event: TraceEvent; events: TraceEvent[]; panel: 'left' | 'right'; label?: string }) {
  const index = events.indexOf(event);
  const selected = useEventsStore((s) => s.selected === index);
  const focus = () => {
    useEventsStore.getState().select(index);
    fitPoints([event.lngLat], panel);
  };
  return (
    <li>
      <button
        type="button"
        onClick={focus}
        aria-pressed={selected}
        className={`flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent ${
          selected ? 'bg-accent/15' : 'bg-surface-2'
        }`}
      >
        <Marker event={event} />
        <span className="min-w-0 flex-1">
          <span className="block">{label ?? event.label}</span>
          <span className="block text-xs text-muted tabular-nums">
            à {formatDistance(event.distanceM)}
            {event.lengthM >= 20 && ` · sur ${formatDistance(event.lengthM)}`}
          </span>
        </span>
      </button>
    </li>
  );
}

function Group({ group, events, panel }: { group: EventGroup; events: TraceEvent[]; panel: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  if (group.count === 1) return <Row event={group.items[0]} events={events} panel={panel} />;

  return (
    <li className="space-y-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Marker event={group.items[0]} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{group.label}</span>
          {group.lengthM >= 20 && <span className="block text-xs text-muted">{formatDistance(group.lengthM)} au total</span>}
        </span>
        {open ? <ChevronUp className="size-4 shrink-0" aria-hidden="true" /> : <ChevronDown className="size-4 shrink-0" aria-hidden="true" />}
      </button>
      {open && (
        <ul className="space-y-1 pl-4">
          {group.items.map((event) => (
            <Row key={`${event.distanceM}-${event.label}`} event={event} events={events} panel={panel} />
          ))}
        </ul>
      )}
    </li>
  );
}

// Passages regroupés par nature ; toucher un passage le met en évidence sur la carte.
export function EventList({ events, panel, empty }: { events: TraceEvent[]; panel: 'left' | 'right'; empty: string }) {
  const groups = useMemo(() => groupEvents(events), [events]);
  if (groups.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-1">
      {groups.map((group) => (
        <Group key={group.kind} group={group} events={events} panel={panel} />
      ))}
    </ul>
  );
}
