import { Check, Crosshair, LocateFixed, MapPinPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { useViewStore } from '@/features/map/viewStore';
import { POI_INFO, POI_KINDS, POI_NAME_MAX, POI_NOTE_MAX, type PoiKind } from '@/features/poi/poi';
import { addPoi, removePoi, updatePoi } from '@/features/poi/poiActions';
import { PoiFinder, PoiGlyph, PoiKindText } from '@/features/poi/PoiFinder';
import { locateOnLine } from '@/features/poi/poiPosition';
import { usePoiStore } from '@/features/poi/poiStore';
import { showRoute } from '@/features/routes/routeActions';
import { routePath } from '@/features/routing/path';
import { formatDistance } from '@/lib/format';
import type { LngLat } from '@/lib/geo';
import { type StagePlan } from './plan';
import { stagePois, type StagePoi } from './stagePois';
import { placeName } from './tripEdit';
import { BUTTON, FIELD, ICON, ON, PRIMARY } from './tripUi';
import { DEFAULT_START_TIME, type Trip } from './types';

// Un point trop loin du tracé de la journée est signalé, sans être refusé : on peut vouloir un détour ou un lieu à l'écart.
const FAR_M = 5000;

const meta = (poi: StagePoi): string =>
  [
    `km ${(poi.alongM / 1000).toFixed(1)}`,
    poi.at ? `vers ${poi.at}` : null,
    Number.isFinite(poi.offM) && poi.offM >= 30 ? `à ${formatDistance(poi.offM)} du tracé` : null,
    poi.auto ? 'proposé' : null,
  ]
    .filter(Boolean)
    .join(' · ');

function KindSelect({ value, onChange }: { value: PoiKind; onChange: (kind: PoiKind) => void }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">Catégorie</span>
      <select value={value} onChange={(e) => onChange(e.target.value as PoiKind)} className={FIELD}>
        {POI_KINDS.map((k) => (
          <option key={k} value={k}>
            {POI_INFO[k].glyph} {POI_INFO[k].label}
          </option>
        ))}
      </select>
    </label>
  );
}

function TextField({ label, value, max, placeholder, onChange }: { label: string; value: string; max: number; placeholder?: string; onChange: (value: string) => void }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input type="text" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={FIELD} />
    </label>
  );
}

function PoiRow({ routeId, poi }: { routeId: string; poi: StagePoi }) {
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<PoiKind>(poi.kind);
  const [name, setName] = useState(poi.name);
  const [note, setNote] = useState(poi.note ?? '');

  const startEditing = () => {
    setKind(poi.kind);
    setName(poi.name);
    setNote(poi.note ?? '');
    setEditing(true);
  };

  if (editing) {
    return (
      <li className="space-y-2 rounded-2xl p-3 ring-1 ring-line">
        <KindSelect value={kind} onChange={setKind} />
        <TextField label="Nom" value={name} max={POI_NAME_MAX} onChange={setName} />
        <TextField label="Note" value={note} max={POI_NOTE_MAX} onChange={setNote} />
        <div className="flex gap-2">
          <button type="button" onClick={() => setEditing(false)} className={`${BUTTON} flex-1`}>
            Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              void updatePoi(routeId, poi.id, { kind, name, note }).then((ok) => ok && setEditing(false));
            }}
            className={`${PRIMARY} flex-1`}
          >
            <Check className="size-4" aria-hidden="true" />
            Enregistrer
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-1 rounded-2xl bg-surface p-1.5 pl-2.5">
      <button type="button" onClick={() => fitPoints([poi.lngLat])} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent">
        <PoiGlyph kind={poi.kind} />
        <span className="min-w-0">
          <PoiKindText kind={poi.kind} name={poi.name} />
          <span className="block text-sm font-medium break-words">{poi.name}</span>
          <span className="block text-xs text-muted tabular-nums">{meta(poi)}</span>
          {poi.note && <span className="block text-xs text-muted break-words">{poi.note}</span>}
        </span>
      </button>
      <button type="button" aria-label={`Modifier ${poi.name}`} title="Modifier" onClick={startEditing} className={ICON}>
        <Pencil className="size-4" aria-hidden="true" />
      </button>
      <button type="button" aria-label={`Supprimer ${poi.name}`} title="Supprimer" onClick={() => void removePoi(routeId, poi.id)} className={ICON}>
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

interface Chosen {
  lngLat: LngLat;
  label: string;
}

// Ajout d'un lieu à la journée : on le situe (recherche, position GPS, centre de la carte ou toucher sur la carte), puis on le qualifie.
function AddPoi({ stage, onDone }: { stage: StagePlan; onDone: () => void }) {
  const route = stage.route!;
  const fix = useGpsStore((s) => s.fix);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [kind, setKind] = useState<PoiKind>('visit');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const line = useMemo(() => routePath(route), [route]);
  const where = useMemo(() => (chosen ? locateOnLine(line, [{ lngLat: chosen.lngLat }])[0] : null), [chosen, line]);

  const choose = (next: Chosen) => {
    setChosen(next);
    setName(/^-?\d/.test(next.label) ? '' : placeName(next.label));
  };

  const onMap = () => {
    useUiStore.getState().closePanel();
    showRoute(route);
    usePoiStore.getState().startPlacing(route.id, true);
  };

  const submit = async () => {
    if (!chosen) return;
    const ok = await addPoi(route.id, { kind, name: name.trim() || POI_INFO[kind].label, lngLat: chosen.lngLat, note: note.trim() || undefined });
    if (ok) onDone();
  };

  return (
    <div className="space-y-3 rounded-2xl p-3 ring-1 ring-line">
      {!chosen ? (
        <>
          <PlaceSearch ariaLabel="Lieu du point d'intérêt" placeholder="Lieu, adresse ou coordonnées" value={null} onChoose={choose} />
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                if (fix) choose({ lngLat: [fix.lng, fix.lat], label: 'Ma position' });
                else {
                  startGps();
                  useToastStore.getState().push({ kind: 'info', message: 'Recherche de la position GPS : touchez « Ma position » dans un instant.' });
                }
              }}
              className={`${BUTTON} flex-col gap-1 bg-surface-2 px-1 text-xs`}
            >
              <LocateFixed className="size-4" aria-hidden="true" />
              Ma position
            </button>
            <button type="button" onClick={() => choose({ lngLat: useViewStore.getState().center, label: 'Point de la carte' })} className={`${BUTTON} flex-col gap-1 bg-surface-2 px-1 text-xs`}>
              <Crosshair className="size-4" aria-hidden="true" />
              Centre de la carte
            </button>
            <button type="button" onClick={onMap} className={`${BUTTON} flex-col gap-1 bg-surface-2 px-1 text-xs`}>
              <MapPinPlus className="size-4" aria-hidden="true" />
              Sur la carte
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-medium break-words">{chosen.label}</span>
              {where && Number.isFinite(where.offM) && (
                <span className="block text-xs text-muted tabular-nums">
                  km {(where.alongM / 1000).toFixed(1)} du jour {stage.day} · à {formatDistance(where.offM)} du tracé
                </span>
              )}
            </p>
            <button type="button" onClick={() => setChosen(null)} className={`${BUTTON} shrink-0 bg-surface-2`}>
              Changer de lieu
            </button>
          </div>
          {where && where.offM > FAR_M && <p className="rounded-xl bg-[#fde68a] px-2.5 py-1.5 text-xs text-[#111827]">Ce lieu est loin du parcours de cette journée : prévoyez un détour.</p>}
          <KindSelect value={kind} onChange={setKind} />
          <TextField label="Nom du point d'intérêt" value={name} max={POI_NAME_MAX} placeholder={POI_INFO[kind].label} onChange={setName} />
          <TextField label="Note du point d'intérêt" value={note} max={POI_NOTE_MAX} placeholder="Horaires, tarif, idée de visite…" onChange={setNote} />
          <div className="flex gap-2">
            <button type="button" onClick={onDone} className={`${BUTTON} flex-1`}>
              Annuler
            </button>
            <button type="button" onClick={() => void submit()} className={`${PRIMARY} flex-1`}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter à la journée {stage.day}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Points d'intérêt d'une journée : liste dans l'ordre du trajet, ajout par recherche de lieu, position, carte ou recherche le long du parcours.
export function TripStagePois({ trip, stage }: { trip: Trip; stage: StagePlan }) {
  const route = stage.route!;
  const startTime = stage.info.startTime ?? trip.startTime ?? DEFAULT_START_TIME;
  const entries = useMemo(() => stagePois(route, startTime), [route, startTime]);
  const [mode, setMode] = useState<'none' | 'add' | 'find'>('none');
  const line = useMemo(() => routePath(route), [route]);

  const toggle = (next: 'add' | 'find') => {
    const on = mode !== next;
    setMode(on ? next : 'none');
    // Pour chercher le long du trajet, la journée s'affiche seule sur la carte, cadrée.
    if (on && next === 'find') showRoute(route);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Points d’intérêt de la journée{entries.length > 0 ? ` (${entries.length})` : ''}</p>
      {entries.length === 0 ? (
        <p className="text-xs text-muted">Aucun point d’intérêt. Ajoutez un lieu à voir, une pause, une source, un point de vue : il apparaît sur la carte, dans le road book et dans le résumé du voyage.</p>
      ) : (
        <ul className="space-y-1.5" aria-label={`Points d'intérêt du jour ${stage.day}`}>
          {entries.map((poi) => (
            <PoiRow key={poi.id} routeId={route.id} poi={poi} />
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <button type="button" aria-pressed={mode === 'add'} onClick={() => toggle('add')} className={`${BUTTON} flex-1 ${mode === 'add' ? ON : ''}`}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter un lieu
        </button>
        <button type="button" aria-pressed={mode === 'find'} onClick={() => toggle('find')} className={`${BUTTON} flex-1 ${mode === 'find' ? ON : ''}`}>
          <Search className="size-4" aria-hidden="true" />
          Chercher sur le trajet
        </button>
      </div>

      {mode === 'add' && <AddPoi stage={stage} onDone={() => setMode('none')} />}
      {mode === 'find' && (
        <PoiFinder line={line} known={route.pois ?? []} onAdd={(poi) => void addPoi(route.id, poi)} onRemove={(id) => void removePoi(route.id, id)} target={{ routeId: route.id }} />
      )}
    </div>
  );
}
