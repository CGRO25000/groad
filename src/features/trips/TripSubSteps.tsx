import { ArrowDown, ArrowUp, BedDouble, Coffee, Crosshair, Fuel, LocateFixed, MapPin, Moon, Plus, Search, Utensils, X } from 'lucide-react';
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
import { isViaPoi, STAY_ID } from './autoPlan';
import { stagePois, type StagePoi } from './stagePois';
import { insertWaypoint, moveWaypoint, placeName, removeWaypoint, setOvernight } from './tripEdit';
import { insertionIndex, joinLines, placeWaypoints } from './tripTree';
import { useTripsStore } from './tripsStore';
import { BUTTON, FIELD, ON, PRIMARY } from './tripUi';
import type { TripData } from './useTripData';
import { DEFAULT_START_TIME, LIMITS, type Trip, type TripWaypoint } from './types';

const update = (id: string, change: (trip: Trip) => Trip) => void useTripsStore.getState().update(id, change);

const SMALL = 'grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

type Row =
  | { key: string; alongM: number; type: 'waypoint'; point: TripWaypoint; index: number }
  | { key: string; alongM: number; type: 'stop' | 'marker' | 'stay'; poi: StagePoi };

const km = (m: number): string => `km ${(Math.max(0, m) / 1000).toFixed(1)}`;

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

// Sous-étapes d'une étape calculée : lieux et points d'intérêt par lesquels le trajet passe, pauses et nuit proposées. Tout se déplace et se supprime ; le trajet est recalculé ensuite.
export function TripSubSteps({ data, index }: { data: TripData; index: number }) {
  const { trip, plan } = data;
  const stage = plan.stages[index];
  const route = stage.route!;
  const waypoints = trip.waypoints ?? [];
  const [mode, setMode] = useState<'none' | 'add' | 'find'>('none');
  const lines = useMemo(() => plan.stages.map((s) => (s.route ? routePath(s.route) : [])), [plan.stages]);
  const startTime = stage.info.startTime ?? trip.startTime ?? DEFAULT_START_TIME;

  const rows = useMemo<Row[]>(() => {
    const placed = placeWaypoints(lines, waypoints);
    const dayStart = index === 0 ? 0 : (joinLines(lines).ends[index - 1] ?? 0);
    const mine: Row[] = placed
      .filter((p) => p.index > 0 && p.index < waypoints.length - 1 && p.day === index)
      .map((p) => ({ key: waypoints[p.index].id, alongM: p.alongM - dayStart, type: 'waypoint', point: waypoints[p.index], index: p.index }));
    const others: Row[] = stagePois(route, startTime)
      .filter((poi) => !isViaPoi(poi.id))
      .map((poi) => ({ key: poi.id, alongM: poi.alongM, type: poi.id.startsWith(`${STAY_ID}-`) ? 'stay' : poi.auto ? 'stop' : 'marker', poi }));
    const stay = others.filter((r) => r.type === 'stay');
    return [...mine, ...others.filter((r) => r.type !== 'stay')].sort((a, b) => a.alongM - b.alongM).concat(stay);
  }, [lines, waypoints, route, startTime, index]);

  const here = rows.flatMap((r) => (r.type === 'waypoint' ? [r.point] : []));
  const known: Poi[] = here.flatMap((w) => (w.poi ? [{ id: w.id, kind: w.poi, name: w.name, lngLat: w.lngLat }] : []));
  const last = waypoints.length - 1;

  const convert = (poi: StagePoi) => {
    update(trip.id, (t) => insertWaypoint(t, { id: newId(), name: poi.name, lngLat: poi.lngLat, poi: poi.kind }, insertionIndex(lines, t.waypoints ?? [], poi.lngLat, index)));
    void removePoi(route.id, poi.id);
  };

  return (
    <div className="space-y-2">
      <ul aria-label={`Sous-étapes du jour ${stage.day}`} className="space-y-1">
        {rows.map((row) => {
          if (row.type === 'waypoint') {
            const { point, index: i } = row;
            return (
              <li key={row.key} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface px-2.5 py-1.5">
                {point.poi ? <PoiGlyph kind={point.poi} /> : <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />}
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium break-words">{point.name}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {point.poi ? POI_INFO[point.poi].label : 'Passage'} · {km(row.alongM)}
                    {point.overnight ? ' · nuit ici' : ''}
                  </span>
                </span>
                <button type="button" aria-label={`Monter ${point.name} (étape)`} disabled={i <= 1} onClick={() => update(trip.id, (t) => moveWaypoint(t, i, -1))} className={SMALL}>
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Descendre ${point.name} (étape)`} disabled={i >= last - 1} onClick={() => update(trip.id, (t) => moveWaypoint(t, i, 1))} className={SMALL}>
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
              <button type="button" aria-label={`Passer par ${poi.name}`} title="Faire passer le trajet par ce lieu" onClick={() => convert(poi)} className={`${BUTTON} shrink-0 px-2 text-xs`}>
                Passer par ici
              </button>
              <button type="button" aria-label={`Supprimer ${poi.name}`} onClick={() => void removePoi(route.id, poi.id)} className={SMALL}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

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
