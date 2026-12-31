import { CHECKLIST_SUGGESTIONS, LIMITS, statusOf, type ChecklistItem, type StageInfo, type Trip, type TripStatus, type TripWaypoint } from './types';
import { shareableTrip } from './sanitize';

const ORDER: Record<TripStatus, number> = { running: 0, planned: 1, draft: 2, done: 3 };

// En cours d'abord, puis les prochains départs par date, puis les brouillons, et les voyages terminés en dernier.
export function sortTrips(trips: Trip[]): Trip[] {
  return [...trips].sort((a, b) => {
    const byStatus = ORDER[statusOf(a)] - ORDER[statusOf(b)];
    if (byStatus !== 0) return byStatus;
    if (a.startDate && b.startDate && a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
    if (a.startDate && !b.startDate) return -1;
    if (!a.startDate && b.startDate) return 1;
    return b.updatedAt - a.updatedAt;
  });
}

const empty = (v: unknown): boolean => v === undefined || v === null || v === '' || v === false || v === 0 || (Array.isArray(v) && v.length === 0);

// Fiche d'étape sans valeur vide : une étape sans réglage n'occupe pas de place dans le voyage.
function compact(info: StageInfo): StageInfo | undefined {
  const entries = Object.entries(info).filter(([, value]) => !empty(value));
  return entries.length > 0 ? (Object.fromEntries(entries) as StageInfo) : undefined;
}

export function withStage(trip: Trip, routeId: string, patch: Partial<StageInfo>): Trip {
  const next = compact({ ...trip.stageInfo?.[routeId], ...patch });
  const stageInfo = { ...trip.stageInfo };
  if (next) stageInfo[routeId] = next;
  else delete stageInfo[routeId];
  const out: Trip = { ...trip, stageInfo };
  if (Object.keys(stageInfo).length === 0) delete out.stageInfo;
  return out;
}

export function addStage(trip: Trip, routeId: string): Trip {
  if (trip.stageIds.includes(routeId) || trip.stageIds.length >= LIMITS.stages) return trip;
  return { ...trip, stageIds: [...trip.stageIds, routeId], finishedAt: undefined };
}

export function removeStage(trip: Trip, routeId: string): Trip {
  const out: Trip = { ...trip, stageIds: trip.stageIds.filter((id) => id !== routeId) };
  if (trip.stageInfo?.[routeId]) {
    const { [routeId]: _gone, ...rest } = trip.stageInfo;
    if (Object.keys(rest).length > 0) out.stageInfo = rest;
    else delete out.stageInfo;
  }
  return out;
}

export function moveStage(trip: Trip, index: number, delta: number): Trip {
  const target = index + delta;
  if (index < 0 || index >= trip.stageIds.length || target < 0 || target >= trip.stageIds.length) return trip;
  const ids = [...trip.stageIds];
  [ids[index], ids[target]] = [ids[target], ids[index]];
  return { ...trip, stageIds: ids };
}

// Un voyage est terminé quand toutes ses étapes (dont le parcours existe encore) sont faites ; il se rouvre si l'une d'elles est décochée.
export function withProgress(trip: Trip, existing: ReadonlySet<string>, now: number): Trip {
  const ids = trip.stageIds.filter((id) => existing.has(id));
  const finished = ids.length > 0 && ids.every((id) => trip.stageInfo?.[id]?.done === true);
  if (finished && trip.finishedAt === undefined) return { ...trip, startedAt: trip.startedAt ?? now, finishedAt: now };
  if (!finished && trip.finishedAt !== undefined) return { ...trip, finishedAt: undefined };
  return trip;
}

// Remet le voyage à « prévu » : étapes décochées, départ et fin effacés. Les traces associées sont gardées.
export function resetProgress(trip: Trip): Trip {
  const out: Trip = { ...trip, startedAt: undefined, finishedAt: undefined };
  delete out.startedAt;
  delete out.finishedAt;
  return Object.keys(trip.stageInfo ?? {}).reduce((acc, id) => withStage(acc, id, { done: undefined, doneAt: undefined }), out);
}

export function addChecklistItem(trip: Trip, text: string, id: string): Trip {
  const clean = text.trim().slice(0, LIMITS.checklistText);
  const items = trip.checklist ?? [];
  if (!clean || items.length >= LIMITS.checklistItems || items.some((i) => i.text.toLowerCase() === clean.toLowerCase())) return trip;
  return { ...trip, checklist: [...items, { id, text: clean, done: false }] };
}

export function patchChecklist(trip: Trip, id: string, patch: Partial<Pick<ChecklistItem, 'done' | 'text'>> | null): Trip {
  const items = (trip.checklist ?? []).flatMap((item) => (item.id !== id ? [item] : patch ? [{ ...item, ...patch }] : []));
  const out: Trip = { ...trip, checklist: items };
  if (items.length === 0) delete out.checklist;
  return out;
}

// Suggestions pas encore dans la liste, adaptées aux véhicules des étapes.
export function suggestionsFor(trip: Trip, kinds: readonly ('fuel' | 'bike' | 'foot')[]): string[] {
  const have = new Set((trip.checklist ?? []).map((i) => i.text.toLowerCase()));
  return [...CHECKLIST_SUGGESTIONS.common, ...kinds.flatMap((k) => CHECKLIST_SUGGESTIONS[k])].filter((text, i, all) => !have.has(text.toLowerCase()) && all.indexOf(text) === i);
}

// Nom court d'un lieu : « Bienne, Berne, Suisse » devient « Bienne » ; des coordonnées restent entières.
const COORDINATES = /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/;
export function placeName(label: string): string {
  const clean = label.trim();
  const name = COORDINATES.test(clean) ? clean : clean.split(',')[0].trim() || clean || 'Lieu';
  return name.slice(0, LIMITS.waypointName);
}

export function addWaypoint(trip: Trip, point: TripWaypoint): Trip {
  const list = trip.waypoints ?? [];
  if (list.length >= LIMITS.waypoints || list.some((w) => w.id === point.id)) return trip;
  return { ...trip, waypoints: [...list, { ...point, name: placeName(point.name) }] };
}

// Insère un lieu à une place donnée, jamais avant le départ ni après l'arrivée (sans arrivée encore, il s'ajoute à la suite).
export function insertWaypoint(trip: Trip, point: TripWaypoint, index: number): Trip {
  const list = trip.waypoints ?? [];
  if (list.length >= LIMITS.waypoints || list.some((w) => w.id === point.id)) return trip;
  const at = list.length < 2 ? list.length : Math.min(Math.max(1, index), list.length - 1);
  const next = [...list];
  next.splice(at, 0, { ...point, name: placeName(point.name) });
  return { ...trip, waypoints: next };
}

export function removeWaypoint(trip: Trip, id: string): Trip {
  const list = (trip.waypoints ?? []).filter((w) => w.id !== id);
  const out: Trip = { ...trip, waypoints: list };
  if (list.length === 0) delete out.waypoints;
  return out;
}

export function moveWaypoint(trip: Trip, index: number, delta: number): Trip {
  const list = trip.waypoints ?? [];
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return trip;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return { ...trip, waypoints: next };
}

export type WaypointPatch = Partial<Pick<TripWaypoint, 'name' | 'poi' | 'note' | 'pauseMin' | 'lngLat'>>;

// Déplace un lieu du voyage par rapport au lieu saisi voisin ; les pauses et nuits proposées entre les deux ne comptent pas (elles sont recalculées).
export function moveUserWaypoint(trip: Trip, index: number, delta: number): Trip {
  const list = trip.waypoints ?? [];
  const users = list.flatMap((w, i) => (w.auto ? [] : [i]));
  const target = users[users.indexOf(index) + delta];
  if (!users.includes(index) || target === undefined) return trip;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return { ...trip, waypoints: next };
}

// Modifie une sous-étape ; une pause ou un hébergement proposés deviennent les nôtres (`kept`) et survivent aux nouveaux calculs. Un champ à undefined est retiré.
export function patchWaypoint(trip: Trip, id: string, patch: WaypointPatch): Trip {
  const list = trip.waypoints ?? [];
  if (!list.some((w) => w.id === id)) return trip;
  const next = list.map((w) => {
    if (w.id !== id) return w;
    const out: TripWaypoint = { ...w };
    const fields = out as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete fields[key];
      else fields[key] = key === 'name' ? placeName(String(value)) : value;
    }
    if (out.auto) out.kept = true;
    return out;
  });
  return { ...trip, waypoints: next };
}

// Lieux d'un nouveau calcul complet : ce qui a été saisi ou modifié à la main ; les propositions du calcul précédent sont laissées de côté.
export function planWaypoints(trip: Trip): TripWaypoint[] {
  return (trip.waypoints ?? [])
    .filter((w) => !w.auto || w.kept)
    .map((w) => {
      const { endsDay, ...rest } = w;
      return endsDay && w.auto && w.auto !== 'stop' ? { ...rest, overnight: true } : rest;
    });
}

// Nuit imposée à un lieu intermédiaire ; le départ et l'arrivée n'en ont pas.
export function setOvernight(trip: Trip, id: string, overnight: boolean): Trip {
  const list = trip.waypoints ?? [];
  const index = list.findIndex((w) => w.id === id);
  if (index <= 0 || index >= list.length - 1) return trip;
  const next = list.map((w) => {
    if (w.id !== id) return w;
    const { overnight: _old, ...rest } = w;
    const base = w.auto ? { ...rest, kept: true } : rest;
    return overnight ? { ...base, overnight: true } : base;
  });
  return { ...trip, waypoints: next };
}

export interface AutoDayInfo {
  // Heure de départ conseillée quand elle diffère de celle du voyage.
  suggestedStart: string | null;
  stay: { name: string } | null;
}

// Étapes issues d'un calcul automatique : ce qui a été saisi à la main est conservé, les propositions du calcul précédent sont remplacées.
export function withAutoStages(trip: Trip, ids: string[], days: AutoDayInfo[], signature?: string, waypoints?: TripWaypoint[], routeSig?: string): Trip {
  const kept: Record<string, StageInfo> = {};
  for (const id of ids) if (trip.stageInfo?.[id]) kept[id] = trip.stageInfo[id];
  let out: Trip = { ...trip, stageIds: ids, autoRouteIds: ids, stageInfo: kept, finishedAt: undefined };
  if (signature !== undefined) out.autoSig = signature;
  if (routeSig !== undefined) out.routeSig = routeSig;
  if (waypoints) out.waypoints = waypoints;
  if (Object.keys(kept).length === 0) delete out.stageInfo;
  ids.forEach((id, i) => {
    const info = out.stageInfo?.[id] ?? {};
    const day = days[i];
    const patch: Partial<StageInfo> = {};
    if (day?.suggestedStart) {
      if (!info.startTime || info.autoStart) Object.assign(patch, { startTime: day.suggestedStart, autoStart: true });
    } else if (info.autoStart) {
      Object.assign(patch, { startTime: undefined, autoStart: undefined });
    }
    if (day?.stay) {
      if (!info.lodging?.name || info.lodging.auto) patch.lodging = { name: day.stay.name, auto: true };
    } else if (info.lodging?.auto) {
      patch.lodging = undefined;
    }
    out = withStage(out, id, patch);
  });
  return out;
}

// Copie d'un voyage pour en refaire un semblable : mêmes étapes et réglages, sans progression ni traces.
export function copyOf(trip: Trip, id: string, now: number): Trip {
  const base = shareableTrip(trip);
  const copy: Trip = { ...base, id, name: `${trip.name} (copie)`.slice(0, LIMITS.name), createdAt: now, updatedAt: now };
  if (trip.vehicleId) copy.vehicleId = trip.vehicleId;
  return copy;
}
