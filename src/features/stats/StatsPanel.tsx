import { Check, Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Panel, PanelSection } from '@/components/Panel';
import { activeVehicle, useGarageStore, type Vehicle } from '@/features/garage/garageStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { newId } from '@/features/routes/routesStore';
import { formatDistance, formatDuration, formatElevation, formatSpeedKmh } from '@/lib/format';
import { MAINTENANCE_TEMPLATES, MAX_MAINTENANCE_ITEMS, newMaintenanceItem, type DueState, type MaintenanceItem } from './maintenance';
import { describeStatus, dueMaintenance, maintenanceViews, usageLabel } from './maintenanceView';
import { aggregate, yearsOf, type Group, type Totals } from './stats';

const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
const BUTTON = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const CHIP = 'min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

const STATE_TEXT: Record<DueState, string> = { ok: 'text-fg', soon: 'text-accent', overdue: 'text-danger' };
const STATE_BAR: Record<DueState, string> = { ok: 'bg-emerald-500', soon: 'bg-accent', overdue: 'bg-danger' };
const STATE_LABEL: Record<DueState, string> = { ok: '', soon: 'Bientôt', overdue: 'À faire' };

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-lg leading-6 font-semibold tabular-nums">{value}</div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function TotalsGrid({ totals }: { totals: Totals }) {
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-2">
      <Metric label="Sorties" value={String(totals.outings)} />
      <Metric label="Distance" value={formatDistance(totals.distanceM)} />
      <Metric label="En mouvement" value={totals.movingS > 0 ? formatDuration(totals.movingS) : '—'} />
      <Metric label="Dénivelé +" value={totals.ascentM > 0 ? formatElevation(totals.ascentM) : '—'} />
      <Metric label="Vitesse max" value={totals.maxSpeedMs > 0 ? `${formatSpeedKmh(totals.maxSpeedMs)} km/h` : '—'} />
      <Metric label="Moyenne" value={totals.movingS > 0 ? `${formatSpeedKmh(totals.distanceM / totals.movingS)} km/h` : '—'} />
    </div>
  );
}

const toDateInput = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fromDateInput = (text: string): number | null => {
  const ms = Date.parse(`${text}T12:00:00`);
  return Number.isFinite(ms) ? ms : null;
};

function ItemForm({ initial, onSave, onCancel }: { initial: MaintenanceItem; onSave: (item: MaintenanceItem) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial.name);
  const [km, setKm] = useState(initial.intervalKm ? String(initial.intervalKm) : '');
  const [hours, setHours] = useState(initial.intervalHours ? String(initial.intervalHours) : '');
  const [baseH, setBaseH] = useState(initial.baseHours ? String(initial.baseHours) : '');
  const [months, setMonths] = useState(initial.intervalMonths ? String(initial.intervalMonths) : '');
  const [date, setDate] = useState(toDateInput(initial.doneAt || Date.now()));
  const [base, setBase] = useState(initial.baseKm ? String(initial.baseKm) : '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const read = (text: string) => (text.trim() === '' ? undefined : Number(text.replace(',', '.')));
    const positive = (v: number | undefined, digits = 0) => (v !== undefined && v > 0 ? Math.round(v * 10 ** digits) / 10 ** digits : undefined);
    const values = { intervalKm: read(km), intervalHours: read(hours), intervalMonths: read(months), baseKm: read(base), baseHours: read(baseH) };
    const doneAt = fromDateInput(date);
    const invalid = Object.values(values).some((v) => v !== undefined && !(v >= 0));
    const hasInterval = [values.intervalKm, values.intervalHours, values.intervalMonths].some((v) => v !== undefined && v > 0);
    if (!name.trim() || doneAt === null || invalid || !hasInterval) return;
    onSave({
      ...initial,
      name: name.trim().slice(0, 60),
      intervalKm: positive(values.intervalKm),
      intervalHours: positive(values.intervalHours, 1),
      intervalMonths: positive(values.intervalMonths),
      doneAt,
      baseKm: positive(values.baseKm),
      baseHours: positive(values.baseHours, 1),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-2xl bg-surface-2 p-3">
      <label className="block text-sm font-medium">
        Entretien
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={`${FIELD} mt-1 bg-surface`} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm font-medium">
          Tous les (km)
          <input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} placeholder="facultatif" className={`${FIELD} mt-1 bg-surface`} />
        </label>
        <label className="block text-sm font-medium">
          ou tous les (heures)
          <input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="facultatif" className={`${FIELD} mt-1 bg-surface`} />
        </label>
        <label className="block text-sm font-medium">
          ou tous les (mois)
          <input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="facultatif" className={`${FIELD} mt-1 bg-surface`} />
        </label>
        <label className="block text-sm font-medium">
          Dernier entretien
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${FIELD} mt-1 bg-surface`} />
        </label>
        <label className="block text-sm font-medium">
          Déjà parcouru (km)
          <input inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} placeholder="facultatif" className={`${FIELD} mt-1 bg-surface`} />
        </label>
        <label className="block text-sm font-medium">
          Déjà fait (heures)
          <input inputMode="decimal" value={baseH} onChange={(e) => setBaseH(e.target.value)} placeholder="facultatif" className={`${FIELD} mt-1 bg-surface`} />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={BUTTON}>
          Annuler
        </button>
        <button type="submit" className="flex min-h-11 flex-1 items-center justify-center rounded-2xl bg-accent px-3 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          Enregistrer
        </button>
      </div>
    </form>
  );
}

function VehicleMaintenance({ vehicle, vehicles }: { vehicle: Vehicle; vehicles: Vehicle[] }) {
  const tracks = useTracksStore((s) => s.tracks);
  const setMaintenance = useGarageStore((s) => s.setMaintenance);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const now = Date.now();
  const views = useMemo(() => maintenanceViews(vehicle, vehicles, tracks, Date.now()), [vehicle, vehicles, tracks]);
  const items = vehicle.maintenance ?? [];
  const full = items.length >= MAX_MAINTENANCE_ITEMS;

  const replace = (next: MaintenanceItem) => {
    setMaintenance(vehicle.id, items.map((i) => (i.id === next.id ? next : i)));
    setEditing(null);
  };
  const addItem = (item: MaintenanceItem) => {
    setMaintenance(vehicle.id, [...items, item]);
    setAdding(false);
  };

  return (
    <div className="space-y-2 rounded-3xl bg-surface-2/60 p-3 ring-1 ring-line">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <Wrench className="size-4 text-muted" aria-hidden="true" />
        {vehicle.name}
        <span className="font-normal text-muted">· {ACTIVITY_INFO[vehicle.activity].label}</span>
      </h4>
      {views.length === 0 && !adding && <p className="text-sm text-muted">Aucun entretien suivi. Ajoutez-en pour être prévenu à temps.</p>}
      <ul className="space-y-2">
        {views.map(({ item, status }) =>
          editing === item.id ? (
            <li key={item.id}>
              <ItemForm initial={item} onSave={replace} onCancel={() => setEditing(null)} />
            </li>
          ) : (
            <li key={item.id} className="space-y-1.5 rounded-2xl bg-surface p-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{item.name}</span>
                {STATE_LABEL[status.state] && <span className={`shrink-0 text-xs font-semibold ${STATE_TEXT[status.state]}`}>{STATE_LABEL[status.state]}</span>}
              </div>
              <div role="progressbar" aria-label={`Usure : ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.ratio * 100)} className="h-2 overflow-hidden rounded-full bg-line">
                <div className={`h-full rounded-full ${STATE_BAR[status.state]}`} style={{ width: `${Math.max(3, Math.round(status.ratio * 100))}%` }} />
              </div>
              <p className="text-xs text-muted">
                {usageLabel(item, status)} · {describeStatus(status)}
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => replace({ ...item, doneAt: now, baseKm: undefined, baseHours: undefined })}
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  Fait aujourd’hui
                </button>
                <button type="button" aria-label={`Modifier ${item.name}`} onClick={() => setEditing(item.id)} className="grid size-11 place-items-center rounded-xl bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Supprimer ${item.name}`}
                  onClick={() => window.confirm(`Ne plus suivre « ${item.name} » ?`) && setMaintenance(vehicle.id, items.filter((i) => i.id !== item.id))}
                  className="grid size-11 place-items-center rounded-xl bg-surface-2 text-danger focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ),
        )}
      </ul>

      {adding ? (
        <div className="space-y-2">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="group" aria-label="Entretiens courants">
            {MAINTENANCE_TEMPLATES[vehicle.activity].map((template) => (
              <button
                key={template.name}
                type="button"
                onClick={() => addItem(newMaintenanceItem(template, newId(), Date.now()))}
                className={`${CHIP} bg-surface text-fg ring-1 ring-line`}
              >
                {template.name}
              </button>
            ))}
          </div>
          <ItemForm initial={{ id: newId(), name: '', intervalKm: 5000, doneAt: Date.now() }} onSave={addItem} onCancel={() => setAdding(false)} />
        </div>
      ) : (
        <button type="button" disabled={full} onClick={() => setAdding(true)} className={`${BUTTON} w-full disabled:opacity-40`}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter un entretien
        </button>
      )}
    </div>
  );
}

function groupLabel(group: Group, vehicles: Vehicle[]): { title: string; note: string } {
  const vehicle = vehicles.find((v) => v.id === group.vehicleId);
  return vehicle
    ? { title: vehicle.name, note: ACTIVITY_INFO[vehicle.activity].label }
    : { title: `Sans véhicule · ${ACTIVITY_INFO[group.activity].label}`, note: 'traces sans véhicule du garage' };
}

// Cumuls de kilomètres, d'heures et de dénivelé par année et par véhicule, et rappels d'entretien d'après les traces enregistrées.
export default function StatsPanel() {
  const tracks = useTracksStore((s) => s.tracks);
  const vehicles = useGarageStore((s) => s.vehicles);
  const active = useGarageStore(activeVehicle);
  const years = useMemo(() => yearsOf(tracks), [tracks]);
  const thisYear = new Date().getFullYear();
  const [picked, setPicked] = useState<number | 'all' | null>(null);
  const year = picked ?? (years.includes(thisYear) ? thisYear : (years[0] ?? 'all'));
  const result = useMemo(() => aggregate(tracks, vehicles, year), [tracks, vehicles, year]);
  const due = useMemo(() => dueMaintenance(vehicles, tracks, Date.now()), [vehicles, tracks]);
  const shown = result.groups.filter((g) => g.totals.outings > 0 || g.vehicleId !== null);

  return (
    <Panel title="Statistiques et entretien">
      {due.length > 0 && (
        <div role="status" className="space-y-1 rounded-2xl bg-accent/15 p-3 text-sm ring-1 ring-accent/40">
          <p className="font-semibold">Entretien à prévoir</p>
          {due.map(({ vehicle, views }) => (
            <p key={vehicle.id}>
              {vehicle.name} : {views.map((v) => v.item.name).join(', ')}
            </p>
          ))}
        </div>
      )}

      <PanelSection title="Période">
        <div role="radiogroup" aria-label="Période" className="no-scrollbar flex gap-2 overflow-x-auto">
          {([...years, 'all'] as (number | 'all')[]).map((y) => (
            <button key={y} type="button" role="radio" aria-checked={year === y} onClick={() => setPicked(y)} className={`${CHIP} ${year === y ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}>
              {y === 'all' ? 'Tout' : y}
            </button>
          ))}
        </div>
      </PanelSection>

      <PanelSection title="Total">
        {result.total.outings === 0 ? (
          <p className="text-sm text-muted">Aucune trace enregistrée sur cette période. Les statistiques se construisent avec « Enregistrer » : distance, temps en mouvement et dénivelé de chaque sortie.</p>
        ) : (
          <TotalsGrid totals={result.total} />
        )}
      </PanelSection>

      {shown.length > 0 && (
        <PanelSection title="Par véhicule">
          <ul className="space-y-2">
            {shown.map((group) => {
              const { title, note } = groupLabel(group, vehicles);
              return (
                <li key={group.vehicleId ?? group.activity} className="space-y-2 rounded-2xl bg-surface-2 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">{title}</span>
                    <span className="shrink-0 text-xs text-muted">{note}</span>
                  </div>
                  {group.totals.outings === 0 ? <p className="text-sm text-muted">Aucune sortie sur cette période.</p> : <TotalsGrid totals={group.totals} />}
                </li>
              );
            })}
          </ul>
        </PanelSection>
      )}

      <PanelSection title="Entretien">
        {vehicles.length === 0 ? (
          <p className="text-sm text-muted">Ajoutez votre véhicule dans le garage (Réglages › Garage) pour suivre son entretien d’après vos sorties.</p>
        ) : (
          <div className="space-y-3">
            {[...vehicles].sort((a, b) => (a.id === active?.id ? -1 : b.id === active?.id ? 1 : 0)).map((vehicle) => (
              <VehicleMaintenance key={vehicle.id} vehicle={vehicle} vehicles={vehicles} />
            ))}
            <p className="text-xs text-muted">Les kilomètres se comptent à partir des traces enregistrées avec ce véhicule depuis le dernier entretien. Les intervalles proposés sont indicatifs : suivez le carnet du constructeur.</p>
          </div>
        )}
      </PanelSection>
    </Panel>
  );
}
