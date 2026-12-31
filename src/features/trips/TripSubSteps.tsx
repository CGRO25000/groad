import { ArrowDown, ArrowUp, BedDouble, Check, Coffee, Crosshair, Fuel, LocateFixed, MapPin, Moon, Pencil, Plus, Search, Utensils, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useViewStore } from '@/features/map/viewStore';
import { POI_INFO, POI_KINDS, type Poi, type PoiKind } from '@/features/poi/poi';
import { removePoi } from '@/features/poi/poiActions';
import { PoiFinder, PoiGlyph } from '@/features/poi/PoiFinder';
import { showRoute } from '@/features/routes/routeActions';
import { newId } from '@/features/routes/routesStore';
import { routePath } from '@/features/routing/path';
import type { LngLat } from '@/lib/geo';
import { syncStagePois } from './autoApply';
import { STAY_ID, waypointPoiId } from './autoPlan';
import { stagePois, type StagePoi } from './stagePois';
import { insertWaypoint, moveWaypoint, patchWaypoint, placeName, removeWaypoint, setOvernight, type WaypointPatch } from './tripEdit';
import { insertionIndex, joinLines, placeWaypoints } from './tripTree';
import { useTripsStore } from './tripsStore';
import { BUTTON, FIELD, ON, PRIMARY } from './tripUi';
import type { TripData } from './useTripData';
import { DEFAULT_START_TIME, LIMITS, type Trip, type TripWaypoint } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const SMALL = 'grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

type Row =
  | { key: string; alongM: number; type: 'waypoint'; point: TripWaypoint; index: number; end: boolean }
  | { key: string; alongM: number; type: 'stop' | 'marker' | 'stay'; poi: StagePoi };

const km = (m: number): string => `km ${(Math.max(0, m) / 1000).toFixed(1)}`;

const samePoint = (a: LngLat, b: LngLat): boolean => a[0] === b[0] && a[1] === b[1];

function StopIcon({ kind }: { kind: Poi['kind'] }) {
  const Icon = kind === 'fuel' ? Fuel : kind === 'food' ? Utensils : Coffee;
  return <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />;
}

interface Chosen {
  lngLat: LngLat;
  label: string;
}

// Ajout d'un lieu à une étape : on le situe (recherche, position GPS, centre de la carte), puis on choisit s'il s'agit d'un passage ou d'un point d'intérêt.
function AddSubStep({ trip, day, lines, onDone }: { trip: Trip; day: number; lines: LngLat[][]; onDone: () => void }) {
  const fix = useGpsStore((s) => s.fix);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [kind, setKind] = useState<PoiKind | 'via'>('visit');
  const [name, setName] = useState('');
  const full = (trip.waypoints?.length ?? 0) >= LIMITS.waypoints;

  const choose = (next: Chosen) => {
    setChosen(next);
    setName(/^-?\d/.test(next.label) ? '' : placeName(next.label));
  };
  const submit = () => {
    if (!chosen) return;
    const point: TripWaypoint = { id: newId(), name: name.trim() || (kind === 'via' ? 'Passage' : POI_INFO[kind].label), lngLat: chosen.lngLat, ...(kind === 'via' ? {} : { poi: kind }) };
    update(trip.id, (t) => insertWaypoint(t, point, insertionIndex(lines, t.waypoints ?? [], chosen.lngLat, day)));
    onDone();
  };

  return (
    <div className="space-y-3 rounded-2xl p-3 ring-1 ring-line">
      {!chosen ? (
        <>
          <PlaceSearch ariaLabel="Lieu à ajouter à l'étape" placeholder="Lieu, adresse ou coordonnées" value={null} onChoose={choose} />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={full}
              onClick={() => {
                if (fix) choose({ lngLat: [fix.lng, fix.lat], label: 'Ma position' });
                else {
                  startGps();
                  useToastStore.getState().push({ kind: 'info', message: 'Recherche de la position GPS : touchez « Ma position » dans un instant.' });
                }
              }}
              className={`${BUTTON} flex-col gap-1 px-1 text-xs`}
            >
              <LocateFixed className="size-4" aria-hidden="true" />
              Ma position
            </button>
            <button type="button" disabled={full} onClick={() => choose({ lngLat: useViewStore.getState().center, label: 'Point de la carte' })} className={`${BUTTON} flex-col gap-1 px-1 text-xs`}>
              <Crosshair className="size-4" aria-hidden="true" />
              Centre de la carte
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-sm font-medium break-words">{chosen.label}</p>
            <button type="button" onClick={() => setChosen(null)} className={`${BUTTON} shrink-0`}>
              Changer de lieu
            </button>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Type de lieu</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as PoiKind | 'via')} className={FIELD}>
              <option value="via">Passage (étape sans catégorie)</option>
              {POI_KINDS.map((k) => (
                <option key={k} value={k}>
                  {POI_INFO[k].glyph} {POI_INFO[k].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Nom du lieu</span>
            <input type="text" value={name} maxLength={LIMITS.waypointName} onChange={(e) => setName(e.target.value)} className={FIELD} />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onDone} className={`${BUTTON} flex-1`}>
              Annuler
            </button>
            <button type="button" onClick={submit} className={`${PRIMARY} flex-1`}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter à l’étape
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Modification d'une sous-étape : nom, catégorie, note, durée de l'arrêt et lieu. Le trajet suit si le lieu change.
function EditSubStep({ point, onSave, onCancel }: { point: TripWaypoint; onSave: (patch: WaypointPatch) => void; onCancel: () => void }) {
  const [name, setName] = useState(point.name);
  const [kind, setKind] = useState<PoiKind | 'via'>(point.poi ?? 'via');
  const [note, setNote] = useState(point.note ?? '');
  const [pause, setPause] = useState(point.pauseMin ? String(point.pauseMin) : '');
  const [moved, setMoved] = useState<Chosen | null>(null);
  const [moving, setMoving] = useState(false);

  const save = () => {
    const minutes = Math.round(Number(pause.replace(',', '.')));
    onSave({
      name: name.trim() || point.name,
      poi: kind === 'via' ? undefined : kind,
      note: note.trim() || undefined,
      pauseMin: Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, LIMITS.pauseMin) : undefined,
      ...(moved ? { lngLat: moved.lngLat } : {}),
    });
  };

  return (
    <li className="space-y-2.5 rounded-xl bg-surface p-3 ring-1 ring-line">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Nom de la sous-étape</span>
        <input type="text" value={name} maxLength={LIMITS.waypointName} onChange={(e) => setName(e.target.value)} className={FIELD} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Catégorie</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as PoiKind | 'via')} className={FIELD}>
          <option value="via">Passage (sans catégorie)</option>
          {POI_KINDS.map((k) => (
            <option key={k} value={k}>
              {POI_INFO[k].glyph} {POI_INFO[k].label}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Note</span>
        <input type="text" value={note} maxLength={LIMITS.waypointNote} placeholder="Horaires, réservation, idée de visite…" onChange={(e) => setNote(e.target.value)} className={FIELD} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Durée de l’arrêt (minutes)</span>
        <input type="text" inputMode="numeric" value={pause} placeholder="Aucun arrêt" onChange={(e) => setPause(e.target.value)} className={FIELD} />
      </label>
      <div className="space-y-2">
        <button type="button" aria-expanded={moving} onClick={() => setMoving(!moving)} className={`${BUTTON} w-full ${moving ? ON : ''}`}>
          <MapPin className="size-4" aria-hidden="true" />
          {moved ? `Nouveau lieu : ${placeName(moved.label)}` : 'Changer de lieu'}
        </button>
        {moving && (
          <PlaceSearch
            ariaLabel="Nouveau lieu de la sous-étape"
            placeholder="Lieu, adresse ou coordonnées"
            value={null}
            onChoose={(place) => {
              setMoved(place);
              setMoving(false);
            }}
          />
        )}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={`${BUTTON} flex-1`}>
          Annuler
        </button>
        <button type="button" onClick={save} className={`${PRIMARY} flex-1`}>
          <Check className="size-4" aria-hidden="true" />
          Enregistrer
        </button>
      </div>
    </li>
  );
}

// Sous-étapes d'une étape calculée : lieux, points d'intérêt, pauses et nuit, tous par où passe le trajet. Chacun se modifie, se déplace et se supprime ; le trajet est recalculé ensuite.
export function TripSubSteps({ data, index }: { data: TripData; index: number }) {
  const { trip, plan } = data;
  const stage = plan.stages[index];
  const route = stage.route!;
  const waypoints = trip.waypoints ?? [];
  const [mode, setMode] = useState<'none' | 'add' | 'find'>('none');
  const [editing, setEditing] = useState<string | null>(null);
  const lines = useMemo(() => plan.stages.map((s) => (s.route ? routePath(s.route) : [])), [plan.stages]);
  const startTime = stage.info.startTime ?? trip.startTime ?? DEFAULT_START_TIME;
  const located = useMemo(() => stagePois(route, startTime), [route, startTime]);

  const rows = useMemo<Row[]>(() => {
    // Les sous-étapes du jour : les lieux de la liste après le départ de l'étape, jusqu'à sa fin comprise.
    const first = route.points[0];
    const lastPoint = route.points[route.points.length - 1];
    const start = waypoints.findIndex((w) => samePoint(w.lngLat, first));
    let end = -1;
    for (let k = waypoints.length - 1; k >= 0; k--) {
      if (samePoint(waypoints[k].lngLat, lastPoint)) {
        end = k;
        break;
      }
    }
    const placed = placeWaypoints(lines, waypoints);
    const dayStart = index === 0 ? 0 : (joinLines(lines).ends[index - 1] ?? 0);
    const mine: Row[] =
      start >= 0 && end > start
        ? waypoints.flatMap((point, k) =>
            k > start && k <= end && k < waypoints.length - 1
              ? [{ key: point.id, alongM: placed[k].alongM - dayStart, type: 'waypoint' as const, point, index: k, end: k === end }]
              : [],
          )
        : // Étape d'un ancien calcul : ses lieux sont ceux que le tracé de la journée traverse.
          placed
            .filter((p) => p.index > 0 && p.index < waypoints.length - 1 && p.day === index)
            .map((p) => ({ key: waypoints[p.index].id, alongM: p.alongM - dayStart, type: 'waypoint' as const, point: waypoints[p.index], index: p.index, end: false }));
    const listed = new Set(waypoints.map(waypointPoiId));
    const others: Row[] = located
      .filter((poi) => !listed.has(poi.id))
      .map((poi) => ({ key: poi.id, alongM: poi.alongM, type: poi.id.startsWith(`${STAY_ID}-`) ? 'stay' : poi.auto ? 'stop' : 'marker', poi }));
    const stay = others.filter((r) => r.type === 'stay');
    const body = [...mine.filter((r) => r.type === 'waypoint' && !r.end), ...others.filter((r) => r.type !== 'stay')].sort((a, b) => a.alongM - b.alongM);
    return [...body, ...mine.filter((r) => r.type === 'waypoint' && r.end), ...stay];
  }, [lines, waypoints, route, located, index]);

  const here = rows.flatMap((r) => (r.type === 'waypoint' ? [r.point] : []));
  const known: Poi[] = here.flatMap((w) => (w.poi ? [{ id: w.id, kind: w.poi, name: w.name, lngLat: w.lngLat }] : []));
  const ends = rows.flatMap((r) => (r.type === 'waypoint' && r.end ? [r.index] : []));
  const lastInside = rows.reduce((max, r) => (r.type === 'waypoint' && !r.end ? Math.max(max, r.index) : max), -1);
  const firstInside = rows.reduce((min, r) => (r.type === 'waypoint' && !r.end ? Math.min(min, r.index) : min), Infinity);

  const convert = (poi: StagePoi) => {
    update(trip.id, (t) => insertWaypoint(t, { id: newId(), name: poi.name, lngLat: poi.lngLat, poi: poi.kind }, insertionIndex(lines, t.waypoints ?? [], poi.lngLat, index)));
    void removePoi(route.id, poi.id);
  };

  const save = (id: string, patch: WaypointPatch) => {
    setEditing(null);
    void useTripsStore
      .getState()
      .update(trip.id, (t) => patchWaypoint(t, id, patch))
      .then(() => syncStagePois(trip.id));
  };

  return (
    <div className="space-y-2">
      <ul aria-label={`Sous-étapes du jour ${stage.day}`} className="space-y-1">
        {rows.map((row) => {
          if (row.type === 'waypoint') {
            const { point, index: i } = row;
            if (editing === point.id) return <EditSubStep key={row.key} point={point} onSave={(patch) => save(point.id, patch)} onCancel={() => setEditing(null)} />;
            const at = located.find((p) => p.id === waypointPoiId(point))?.at ?? null;
            const lodging = point.poi === 'lodging' || point.poi === 'camp';
            const night = row.end || point.overnight === true;
            return (
              <li key={row.key} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface px-2.5 py-1.5">
                {night && lodging ? <BedDouble className="size-4 shrink-0 text-muted" aria-hidden="true" /> : point.poi ? <PoiGlyph kind={point.poi} /> : <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />}
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium break-words">{point.name}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {row.end ? 'Fin de journée · ' : ''}
                    {point.poi ? POI_INFO[point.poi].label : 'Passage'} · {km(row.alongM)}
                    {at ? ` · vers ${at}` : ''}
                    {point.pauseMin ? ` · arrêt ${point.pauseMin} min` : ''}
                    {point.overnight && !row.end ? ' · nuit ici' : ''}
                  </span>
                  {point.note && <span className="block text-xs text-muted break-words">{point.note}</span>}
                </span>
                <button type="button" aria-label={`Modifier ${point.name} (étape)`} title="Modifier" onClick={() => setEditing(point.id)} className={SMALL}>
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                {!row.end && (
                  <>
                    <button type="button" aria-label={`Monter ${point.name} (étape)`} disabled={i <= firstInside} onClick={() => update(trip.id, (t) => moveWaypoint(t, i, -1))} className={SMALL}>
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={`Descendre ${point.name} (étape)`} disabled={i >= lastInside} onClick={() => update(trip.id, (t) => moveWaypoint(t, i, 1))} className={SMALL}>
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={point.overnight === true}
                      aria-label={`Nuit à ${point.name}`}
                      title="Terminer la journée ici"
                      onClick={() => update(trip.id, (t) => setOvernight(t, point.id, point.overnight !== true))}
                      className={`${SMALL} ${point.overnight ? ON : ''}`}
                    >
                      <Moon className="size-4" aria-hidden="true" />
                    </button>
                  </>
                )}
                <button type="button" aria-label={`Retirer ${point.name} du jour ${stage.day}`} onClick={() => update(trip.id, (t) => removeWaypoint(t, point.id))} className={SMALL}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          }
          const { poi } = row;
          if (row.type === 'stay') {
            return (
              <li key={row.key} className="flex items-start gap-1.5 px-2.5 py-1 text-xs text-muted">
                <BedDouble className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">Nuit : {poi.name}</span>
              </li>
            );
          }
          if (row.type === 'stop') {
            return (
              <li key={row.key} className="flex items-start gap-1.5 px-2.5 py-1 text-xs text-muted">
                <StopIcon kind={poi.kind} />
                <span className="min-w-0 break-words">{[poi.name, poi.note].filter(Boolean).join(' · ')}</span>
              </li>
            );
          }
          return (
            <li key={row.key} className="flex items-center gap-1.5 rounded-xl bg-surface px-2.5 py-1.5">
              <PoiGlyph kind={poi.kind} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium break-words">{poi.name}</span>
                <span className="block text-xs text-muted tabular-nums">
                  {POI_INFO[poi.kind].label} · {km(row.alongM)} · repère sur la carte
                </span>
              </span>
              <button type="button" aria-label={`Passer par ${poi.name}`} title="En faire une sous-étape : le trajet passe par ce lieu" onClick={() => convert(poi)} className={`${BUTTON} shrink-0 px-2 text-xs`}>
                Passer par ici
              </button>
              <button type="button" aria-label={`Supprimer ${poi.name}`} onClick={() => void removePoi(route.id, poi.id)} className={SMALL}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      {ends.length === 0 && rows.some((r) => r.type === 'stop' || r.type === 'stay') && (
        <p className="text-xs text-muted">Pauses et nuit d’un ancien calcul : recalculez l’itinéraire pour les modifier.</p>
      )}

      <div className="flex gap-2">
        <button type="button" aria-pressed={mode === 'add'} onClick={() => setMode(mode === 'add' ? 'none' : 'add')} className={`${BUTTON} flex-1 ${mode === 'add' ? ON : ''}`}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter un lieu
        </button>
        <button
          type="button"
          aria-pressed={mode === 'find'}
          onClick={() => {
            const on = mode !== 'find';
            setMode(on ? 'find' : 'none');
            if (on) showRoute(route);
          }}
          className={`${BUTTON} flex-1 ${mode === 'find' ? ON : ''}`}
        >
          <Search className="size-4" aria-hidden="true" />
          Chercher sur le trajet
        </button>
      </div>

      {mode === 'add' && <AddSubStep trip={trip} day={index} lines={lines} onDone={() => setMode('none')} />}
      {mode === 'find' && (
        <PoiFinder
          line={lines[index]}
          known={known}
          target={{ routeId: route.id }}
          onAdd={(poi) => update(trip.id, (t) => insertWaypoint(t, { id: newId(), name: poi.name, lngLat: poi.lngLat, poi: poi.kind }, insertionIndex(lines, t.waypoints ?? [], poi.lngLat, index)))}
          onRemove={(id) => update(trip.id, (t) => removeWaypoint(t, id))}
        />
      )}
    </div>
  );
}
