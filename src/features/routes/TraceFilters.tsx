import { RATING_LABEL, RATING_ORDER, type Rating } from '@/features/analysis/types';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { ACTIVITY_INFO } from './activities';
import {
  activeCount,
  criteria,
  GROUP_LABEL,
  NO_FILTER,
  PERIOD_LABEL,
  SORT_LABEL,
  TERRAIN_LABEL,
  TRIP_SCOPE_LABEL,
  type GroupKey,
  type Period,
  type SortKey,
  type TerrainClass,
  type TraceFilter,
  type TripScope,
} from './filter';
import type { Activity } from './types';

const PERIODS = Object.keys(PERIOD_LABEL) as Period[];
const TERRAINS = Object.keys(TERRAIN_LABEL) as TerrainClass[];
const TRIP_SCOPES = Object.keys(TRIP_SCOPE_LABEL) as TripScope[];
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface px-3 text-base ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent';

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
        on ? 'bg-accent text-accent-fg' : 'bg-surface text-fg ring-1 ring-line'
      }`}
    >
      {label}
    </button>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase" aria-hidden="true">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

// Nombre saisi avec une virgule ou un point ; appliqué en quittant le champ ou avec Entrée, pour ne pas réécrire la frappe en cours.
function NumberField({ label, value, unit, onCommit }: { label: string; value: number | null; unit: string; onCommit: (value: number | null) => void }) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  useEffect(() => setDraft(value === null ? '' : String(value)), [value]);
  const commit = () => {
    const clean = draft.replace(/\s/g, '').replace(',', '.');
    const n = clean === '' ? null : Number(clean);
    onCommit(n !== null && Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null);
  };
  return (
    <label className="block min-w-0 flex-1 space-y-1 text-sm">
      <span className="font-medium">
        {label} <span className="font-normal text-muted">({unit})</span>
      </span>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className={FIELD}
      />
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <label className="block min-w-0 flex-1 space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={FIELD}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </label>
  );
}

const toggle = <T,>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

interface Props {
  value: TraceFilter;
  onChange: (next: TraceFilter) => void;
  // Véhicules et difficultés présents dans la liste : seuls ceux-là sont proposés.
  activities: Activity[];
  ratings: Rating[];
  // « 12 parcours · 340 km » : ce que la liste affiche en ce moment.
  summary: string;
  placeholder: string;
  // Faux quand la liste suit son propre ordre (étapes d'un voyage) : ni tri ni regroupement.
  orderable?: boolean;
  // Propose le critère « dans un voyage » (listes de parcours et de traces).
  withTrips?: boolean;
}

// Recherche, filtres (véhicule, dates, distance, dénivelé, terrain, difficulté, hors ligne, voyage), tri et regroupement d'une liste.
export function TraceFilters({ value, onChange, activities, ratings, summary, placeholder, orderable = true, withTrips = true }: Props) {
  const [open, setOpen] = useState(false);
  const count = activeCount(value);
  const active = criteria(value);
  const set = (patch: Partial<TraceFilter>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Rechercher dans la liste</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={value.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder={placeholder}
            autoComplete="off"
            className="min-h-11 w-full rounded-2xl bg-surface-2 pr-3 pl-9 text-base focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
        <button
          type="button"
          aria-label={count > 0 ? `Filtres : ${count} actif${count > 1 ? 's' : ''}` : 'Filtres'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent ${
            open ? 'bg-accent text-accent-fg' : 'bg-surface-2'
          }`}
        >
          <SlidersHorizontal className="size-5" aria-hidden="true" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-fg ring-2 ring-surface">
              {count}
            </span>
          )}
        </button>
      </div>

      {open && (
        <div className="space-y-4 rounded-2xl bg-surface-2 p-3">
          {activities.length > 1 && (
            <Group label="Véhicule">
              {activities.map((a) => (
                <Chip key={a} label={ACTIVITY_INFO[a].label} on={value.activities.includes(a)} onClick={() => set({ activities: toggle(value.activities, a) })} />
              ))}
            </Group>
          )}

          <Group label="Période">
            {PERIODS.map((p) => (
              <Chip key={p} label={PERIOD_LABEL[p]} on={value.period === p} onClick={() => set({ period: p })} />
            ))}
          </Group>
          <div className="flex gap-2">
            <label className="block min-w-0 flex-1 space-y-1 text-sm">
              <span className="font-medium">Du</span>
              <input type="date" value={value.from ?? ''} max={value.to ?? undefined} onChange={(e) => set({ from: e.target.value || null })} className={FIELD} />
            </label>
            <label className="block min-w-0 flex-1 space-y-1 text-sm">
              <span className="font-medium">Au</span>
              <input type="date" value={value.to ?? ''} min={value.from ?? undefined} onChange={(e) => set({ to: e.target.value || null })} className={FIELD} />
            </label>
          </div>

          <div className="flex gap-2">
            <NumberField label="Distance min." unit="km" value={value.minKm} onCommit={(minKm) => set({ minKm })} />
            <NumberField label="Distance max." unit="km" value={value.maxKm} onCommit={(maxKm) => set({ maxKm })} />
          </div>
          <div className="flex gap-2">
            <NumberField label="Dénivelé + min." unit="m" value={value.minAscentM} onCommit={(minAscentM) => set({ minAscentM })} />
            <div className="min-w-0 flex-1" />
          </div>

          <Group label="Terrain">
            {TERRAINS.map((t) => (
              <Chip key={t} label={TERRAIN_LABEL[t]} on={value.terrain.includes(t)} onClick={() => set({ terrain: toggle(value.terrain, t) })} />
            ))}
          </Group>

          {ratings.length > 0 && (
            <Group label="Difficulté">
              {RATING_ORDER.filter((r) => ratings.includes(r)).map((r) => (
                <Chip key={r} label={RATING_LABEL[r]} on={value.ratings.includes(r)} onClick={() => set({ ratings: toggle(value.ratings, r) })} />
              ))}
            </Group>
          )}

          <Group label="Disponibilité">
            <Chip label="Téléchargé hors ligne" on={value.offline} onClick={() => set({ offline: !value.offline })} />
          </Group>
          {withTrips && (
            <div role="radiogroup" aria-label="Voyage" className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase" aria-hidden="true">
                Voyage
              </p>
              <div className="flex flex-wrap gap-1.5">
                {TRIP_SCOPES.map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    role="radio"
                    aria-checked={value.trip === scope}
                    onClick={() => set({ trip: scope })}
                    className={`min-h-11 rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                      value.trip === scope ? 'bg-accent text-accent-fg' : 'bg-surface text-fg ring-1 ring-line'
                    }`}
                  >
                    {TRIP_SCOPE_LABEL[scope]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {orderable && (
            <div className="flex gap-2">
              <Select<SortKey> label="Trier par" value={value.sort} options={SORT_LABEL} onChange={(sort) => set({ sort })} />
              <Select<GroupKey> label="Regrouper par" value={value.group} options={GROUP_LABEL} onChange={(group) => set({ group })} />
            </div>
          )}
        </div>
      )}

      {active.length > 0 && (
        <ul aria-label="Filtres actifs" className="flex flex-wrap gap-1.5">
          {active.map((criterion) => (
            <li key={criterion.id}>
              <button
                type="button"
                aria-label={`Retirer le filtre ${criterion.label}`}
                onClick={() => set(criterion.clear)}
                className="flex min-h-11 items-center gap-1 rounded-full bg-accent/15 px-3 text-sm font-medium ring-1 ring-accent/40 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span>{criterion.label}</span>
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 text-sm text-muted">
        <span role="status">{summary}</span>
        {count > 0 && (
          <button
            type="button"
            onClick={() => onChange({ ...NO_FILTER, sort: value.sort, group: value.group })}
            className="flex min-h-11 items-center gap-1 rounded-full px-3 font-medium text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden="true" />
            Réinitialiser
          </button>
        )}
      </div>
    </div>
  );
}
