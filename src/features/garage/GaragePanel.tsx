import { Box, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { IDENTITY_COLORS } from '@/features/identity/identity';
import { resourceOf } from '@/features/autonomy/autonomy';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { newId } from '@/features/routes/routesStore';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { BODY_LABEL, canonicalMake, suggestMakes, suggestModels, type ModelChoice } from './catalog';
import {
  DEFAULT_ICON,
  MAX_YEAR,
  MIN_YEAR,
  VEHICLE_ICON_LABEL,
  VEHICLE_ICONS,
  useGarageStore,
  type Vehicle,
  type VehicleDraft,
} from './garageStore';
import { vehiclePreview } from './vehicleImages';
import { hasModelManual, itemsToFollow, manualFor } from './manual';
import { SuggestInput } from './SuggestInput';
import { VehicleDetail } from './VehicleDetail';

const FIELD =
  'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
const CHIP = 'min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

function Preview({ icon, color, size = 40 }: { icon: Vehicle['icon']; color: string; size?: number }) {
  return <img src={vehiclePreview(icon, color)} width={size} height={size} alt="" aria-hidden="true" className="shrink-0" />;
}

// Nombre saisi avec une virgule ou un point ; undefined si vide ou hors limites.
function parseAmount(text: string, max: number): number | undefined {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
}

const TANK_MAX = 2000;
const CONSUMPTION_MAX = 100;
const show = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

function capacityLabel(v: Vehicle): string | null {
  if (v.tankL === undefined && v.consumption === undefined) return null;
  const water = resourceOf(v.activity) === 'water';
  const parts = [
    v.tankL !== undefined && `${water ? 'Eau' : 'Réservoir'} ${show(v.tankL)} L`,
    v.consumption !== undefined && `${show(v.consumption)} ${water ? 'L/h' : 'L/100 km'}`,
  ].filter(Boolean);
  return parts.join(' · ');
}

const blank = (): VehicleDraft => ({
  name: '',
  activity: '4x4',
  make: '',
  model: '',
  icon: DEFAULT_ICON['4x4'],
  color: IDENTITY_COLORS[4],
});

function VehicleForm({ initial, onSave, onCancel }: { initial: VehicleDraft; onSave: (draft: VehicleDraft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [tank, setTank] = useState(show(initial.tankL));
  const [consumption, setConsumption] = useState(show(initial.consumption));
  const [year, setYear] = useState(initial.year === undefined ? '' : String(initial.year));
  const set = (patch: Partial<VehicleDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const water = resourceOf(draft.activity) === 'water';
  const tankValue = parseAmount(tank, TANK_MAX);
  const consumptionValue = parseAmount(consumption, CONSUMPTION_MAX);
  const knownMake = canonicalMake(draft.activity, draft.make);
  const yearMax = Math.min(MAX_YEAR, new Date().getFullYear() + 1);
  const yearValue = /^\d{4}$/.test(year.trim()) && Number(year) >= MIN_YEAR && Number(year) <= yearMax ? Number(year) : undefined;
  const invalidYear = year.trim() !== '' && yearValue === undefined;
  const label = [draft.make, draft.model].filter(Boolean).join(' ');

  const changeActivity = (activity: Activity) => {
    // L'aspect suit le type tant qu'il n'a pas été choisi à la main.
    const followsType = draft.icon === DEFAULT_ICON[draft.activity];
    set({ activity, ...(followsType ? { icon: DEFAULT_ICON[activity] } : {}) });
  };

  return (
    <form
      className="space-y-3 rounded-2xl bg-surface-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...draft,
          name: draft.name.trim() || label || ACTIVITY_INFO[draft.activity].label,
          tankL: tankValue,
          consumption: consumptionValue,
          year: yearValue,
        });
      }}
    >
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Nom</span>
        <input
          type="text"
          value={draft.name}
          maxLength={40}
          placeholder={label || 'Mon véhicule'}
          onChange={(e) => set({ name: e.target.value })}
          className={`${FIELD} bg-surface`}
        />
      </label>

      <div role="radiogroup" aria-label="Type de véhicule" className="flex flex-wrap gap-2">
        {ACTIVITY_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={draft.activity === id}
            onClick={() => changeActivity(id)}
            className={`${CHIP} ${draft.activity === id ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'}`}
          >
            {ACTIVITY_INFO[id].label}
          </button>
        ))}
      </div>

      <SuggestInput
        label="Marque"
        value={draft.make}
        onChange={(make) => set({ make })}
        onPick={(make: string) => set({ make })}
        suggest={(query) => suggestMakes(draft.activity, query)}
        textOf={(make) => make}
      />
      <SuggestInput<ModelChoice>
        label="Modèle"
        value={draft.model}
        onChange={(model) => set({ model })}
        onPick={(choice) => set({ make: choice.make, model: choice.model })}
        suggest={(query) => suggestModels(draft.activity, draft.make, query)}
        textOf={(choice) => (knownMake ? choice.model : `${choice.make} ${choice.model}`)}
        detailOf={(choice) => BODY_LABEL[choice.kind]}
      />
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Année modèle</span>
        <input
          type="text"
          inputMode="numeric"
          value={year}
          maxLength={4}
          placeholder="2023"
          aria-invalid={invalidYear}
          onChange={(e) => setYear(e.target.value)}
          className={`${FIELD} bg-surface aria-invalid:ring-2 aria-invalid:ring-danger`}
        />
        <span className="block text-xs text-muted">
          Facultatif. Certains intervalles d’entretien du constructeur changent selon l’année.
          {invalidYear ? ` Saisissez une année entre ${MIN_YEAR} et ${new Date().getFullYear() + 1}.` : ''}
        </span>
      </label>

      <div>
        <div className="mb-1 text-sm font-medium">Autonomie</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-sm">
            <span className="text-muted">{water ? 'Eau emportée (L)' : 'Réservoir (L)'}</span>
            <input
              type="text"
              inputMode="decimal"
              value={tank}
              placeholder={water ? '2' : '60'}
              aria-invalid={tank.trim() !== '' && tankValue === undefined}
              onChange={(e) => setTank(e.target.value)}
              className={`${FIELD} bg-surface aria-invalid:ring-2 aria-invalid:ring-danger`}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted">{water ? 'Consommation (L/h)' : 'Consommation (L/100 km)'}</span>
            <input
              type="text"
              inputMode="decimal"
              value={consumption}
              placeholder={water ? '0,5' : '12'}
              aria-invalid={consumption.trim() !== '' && consumptionValue === undefined}
              onChange={(e) => setConsumption(e.target.value)}
              className={`${FIELD} bg-surface aria-invalid:ring-2 aria-invalid:ring-danger`}
            />
          </label>
        </div>
        <p className="mt-1 text-xs text-muted">
          Sert à prévenir quand deux {water ? 'points d’eau' : 'stations'} sont plus éloignés que votre autonomie. Chiffres à vous : une consommation hors piste est souvent bien supérieure à celle de la route.
          {(tank.trim() !== '' && tankValue === undefined) || (consumption.trim() !== '' && consumptionValue === undefined)
            ? ` Valeurs entre 0 et ${TANK_MAX} L pour la capacité, entre 0 et ${CONSUMPTION_MAX} pour la consommation.`
            : ''}
        </p>
      </div>

      <div>
        <div className="mb-1 text-sm font-medium">Aspect sur la carte</div>
        <div role="radiogroup" aria-label="Aspect sur la carte" className="flex flex-wrap gap-2">
          {VEHICLE_ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              role="radio"
              aria-checked={draft.icon === icon}
              aria-label={VEHICLE_ICON_LABEL[icon]}
              title={VEHICLE_ICON_LABEL[icon]}
              onClick={() => set({ icon })}
              className={`grid size-12 place-items-center rounded-2xl bg-surface ring-2 focus-visible:outline-2 focus-visible:outline-accent ${
                draft.icon === icon ? 'ring-accent' : 'ring-transparent'
              }`}
            >
              <Preview icon={icon} color={draft.color} size={36} />
            </button>
          ))}
        </div>
      </div>

      <div role="radiogroup" aria-label="Couleur du véhicule" className="flex flex-wrap items-center gap-2">
        {IDENTITY_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={draft.color === color}
            aria-label={`Couleur ${color}`}
            onClick={() => set({ color })}
            style={{ background: color }}
            className={`size-11 rounded-full ring-2 ring-offset-2 ring-offset-surface-2 focus-visible:outline-2 focus-visible:outline-accent ${
              draft.color === color ? 'ring-fg' : 'ring-transparent'
            }`}
          />
        ))}
        <label className="relative grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full bg-surface text-sm font-semibold text-muted ring-2 ring-line focus-within:outline-2 focus-within:outline-accent" title="Couleur personnalisée">
          +
          <input
            type="color"
            aria-label="Couleur personnalisée"
            value={/^#[0-9a-f]{6}$/i.test(draft.color) ? draft.color : '#3b82f6'}
            onChange={(e) => set({ color: e.target.value })}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      <div className="flex gap-2">
        <button type="submit" className={`${CHIP} flex-1 bg-accent text-accent-fg`}>
          Enregistrer
        </button>
        <button type="button" onClick={onCancel} className={`${CHIP} flex-1 bg-surface text-fg`}>
          Annuler
        </button>
      </div>
    </form>
  );
}

// Véhicule d'exemple : la Husqvarna FE 350 (enduro 4 temps), dont le manuel est détaillé.
const EXAMPLE: VehicleDraft = {
  name: 'Husqvarna FE 350',
  activity: 'moto',
  make: 'Husqvarna',
  model: 'FE 350',
  icon: 'moto',
  color: '#1d4ed8',
  tankL: 8.5,
};

export default function GaragePanel() {
  const vehicles = useGarageStore((s) => s.vehicles);
  const activeId = useGarageStore((s) => s.activeId);
  const store = useGarageStore.getState;
  // null : liste ; 'new' : ajout ; un identifiant : modification.
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  // Fiche du véhicule ouverte (vue 3D, manuel, rappels).
  const [detailId, setDetailId] = useState<string | null>(null);

  const initial = editing && editing !== 'new' ? vehicles.find((v) => v.id === editing) : undefined;
  const detail = detailId ? vehicles.find((v) => v.id === detailId) : undefined;
  const hasExample = vehicles.some((v) => {
    const manual = manualFor(v);
    return manual !== null && hasModelManual(manual);
  });

  const createExample = () => {
    const id = store().add(EXAMPLE);
    const manual = manualFor(EXAMPLE);
    if (manual) store().setMaintenance(id, itemsToFollow(manual, undefined, Date.now(), newId));
    useToastStore.getState().push({ kind: 'success', message: 'FE 350 ajoutée avec ses rappels d’entretien : le décompte part d’aujourd’hui.' });
    setDetailId(id);
  };

  return (
    <Panel title={detail && !editing ? detail.name : 'Mon garage'}>
      {editing ? (
        <VehicleForm
          initial={initial ? { ...initial } : blank()}
          onCancel={() => setEditing(null)}
          onSave={(draft) => {
            if (initial) store().update(initial.id, draft);
            else store().add(draft);
            setEditing(null);
          }}
        />
      ) : detail ? (
        <VehicleDetail vehicle={detail} onBack={() => setDetailId(null)} onEdit={() => setEditing(detail.id)} />
      ) : (
        <>
          {vehicles.length === 0 ? (
            <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Aucun véhicule. Ajoutez le vôtre parmi plus de 1 500 modèles, ou essayez avec l’exemple : une moto d’enduro avec sa vue 3D, son manuel d’entretien et ses rappels.</p>
          ) : (
            <ul className="space-y-3">
              {vehicles.map((vehicle) => {
                const active = vehicle.id === activeId;
                const label = [vehicle.make, vehicle.model].filter(Boolean).join(' ');
                return (
                  <li key={vehicle.id} className={`rounded-2xl bg-surface-2 p-3 ${active ? 'ring-2 ring-accent' : ''}`}>
                    <div className="flex items-center gap-3">
                      <Preview icon={vehicle.icon} color={vehicle.color} />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium break-words">{vehicle.name}</div>
                        <div className="text-sm text-muted">
                          {ACTIVITY_INFO[vehicle.activity].label}
                          {label && label !== vehicle.name ? ` · ${label}` : ''}
                          {vehicle.year ? ` · ${vehicle.year}` : ''}
                        </div>
                        {capacityLabel(vehicle) && <div className="text-xs text-muted">{capacityLabel(vehicle)}</div>}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => store().setActive(active ? null : vehicle.id)}
                        className={`${CHIP} flex items-center gap-2 ${active ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'}`}
                      >
                        <Check className="size-4" aria-hidden="true" />
                        {active ? 'Actif' : 'Utiliser'}
                      </button>
                      {vehicle.activity !== 'rando' && (
                        <button
                          type="button"
                          aria-label={`Manuel et vue 3D : ${vehicle.name}`}
                          onClick={() => setDetailId(vehicle.id)}
                          className={`${CHIP} flex items-center gap-2 bg-surface text-fg`}
                        >
                          <Box className="size-4" aria-hidden="true" />
                          Manuel et 3D
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Modifier ${vehicle.name}`}
                        title="Modifier"
                        onClick={() => setEditing(vehicle.id)}
                        className="grid size-11 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <Pencil className="size-5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Supprimer ${vehicle.name}`}
                        title="Supprimer"
                        onClick={() => {
                          if (window.confirm(`Supprimer « ${vehicle.name} » du garage ?`)) store().remove(vehicle.id);
                        }}
                        className="grid size-11 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <Trash2 className="size-5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="flex min-h-[calc(var(--btn)*0.95)] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-base font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Plus className="size-5" aria-hidden="true" />
            Ajouter un véhicule
          </button>
          {!hasExample && (
            <button
              type="button"
              onClick={createExample}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Box className="size-4" aria-hidden="true" />
              Exemple : Husqvarna FE 350 Enduro
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
