import { pathLengthM } from '@/features/routes/geometry';
import type { Activity } from '@/features/routes/types';
import type { SurfaceSplit } from '@/features/routing/types';
import type { LngLat } from '@/lib/geo';
import type { Finding } from './osmTags';
import { KIND_INFO, type EventKind, type Level, type Rating, type TraceEvent } from './types';

// Passage du tracé (ou point si fromM = toM) et constats qui s'y appliquent.
export interface Run {
  fromM: number;
  toM: number;
  at: LngLat;
  findings: Finding[];
}

const MERGE_GAP_M = 25;

// Fusionne les passages successifs ayant le même constat (une piste dégradée sur trois voies voisines n'est qu'un passage).
export function mergeRuns(runs: Run[]): TraceEvent[] {
  const events: TraceEvent[] = [];
  const open = new Map<string, TraceEvent>();

  for (const run of runs) {
    for (const finding of run.findings) {
      const key = `${finding.kind}|${finding.label}`;
      const current = open.get(key);
      if (current && run.fromM - (current.distanceM + current.lengthM) <= MERGE_GAP_M) {
        current.lengthM = Math.max(current.lengthM, run.toM - current.distanceM);
        continue;
      }
      const event: TraceEvent = {
        kind: finding.kind,
        level: finding.level,
        distanceM: run.fromM,
        lengthM: Math.max(0, run.toM - run.fromM),
        lngLat: run.at,
        label: finding.label,
      };
      open.set(key, event);
      events.push(event);
    }
  }
  return events.sort((a, b) => a.distanceM - b.distanceM);
}

// Le relief cartographique est lissé et bruité : on mesure sur 100 m et on ne signale que les pentes nettes.
const STEEP_WINDOW_M = 100;
const STEEP_LEVELS: [minPercent: number, level: Level][] = [
  [30, 3],
  [22, 2],
  [15, 1],
];
// Pour un vététiste ou un randonneur, une pente se ressent plus tôt.
const STEEP_SCALE: Partial<Record<Activity, number>> = { vtt: 0.8, rando: 0.8 };
const MAX_STEEP_EVENTS = 40;

// Pentes soutenues, d'après le profil d'altitude échantillonné le long du tracé.
export function steepEvents(coords: LngLat[], dist: number[], ele: number[], activity: Activity = '4x4'): TraceEvent[] {
  const n = Math.min(coords.length, dist.length, ele.length);
  const scale = STEEP_SCALE[activity] ?? 1;
  const levelOf = (percent: number): Level | 0 => STEEP_LEVELS.find(([min]) => Math.abs(percent) >= min * scale)?.[1] ?? 0;

  const events: TraceEvent[] = [];
  const state: { open: { start: number; end: number; level: Level; peak: number } | null } = { open: null };
  const close = () => {
    const open = state.open;
    if (!open) return;
    const length = dist[open.end] - dist[open.start];
    const up = open.peak > 0;
    events.push({
      kind: 'steep',
      level: open.level,
      distanceM: dist[open.start],
      lengthM: length,
      lngLat: coords[open.start],
      label: `${up ? 'Montée' : 'Descente'} jusqu'à ${Math.round(Math.abs(open.peak))} % sur ${Math.round(length / 10) * 10} m`,
    });
    state.open = null;
  };

  let j = 0;
  for (let i = 0; i < n - 1; i++) {
    j = Math.max(j, i + 1);
    while (j < n - 1 && dist[j] - dist[i] < STEEP_WINDOW_M) j++;
    const span = dist[j] - dist[i];
    if (span < STEEP_WINDOW_M / 2) break;
    const percent = ((ele[j] - ele[i]) / span) * 100;
    const level = levelOf(percent);
    const open = state.open;
    if (level === 0) {
      close();
    } else if (open && open.end >= i) {
      open.end = j;
      open.level = Math.max(open.level, level) as Level;
      if (Math.abs(percent) > Math.abs(open.peak)) open.peak = percent;
    } else {
      close();
      state.open = { start: i, end: j, level, peak: percent };
    }
  }
  close();

  return events
    .sort((a, b) => b.level - a.level || b.lengthM - a.lengthM)
    .slice(0, MAX_STEEP_EVENTS)
    .sort((a, b) => a.distanceM - b.distanceM);
}

interface Part {
  coords: LngLat[];
  split: SurfaceSplit | null;
  // Distances relatives au début du tronçon, mesurées par le moteur de calcul.
  events?: TraceEvent[] | null;
}

// Positionne les événements des tronçons le long du parcours entier, à la longueur réelle de chaque tronçon.
export function absoluteEvents(parts: Part[]): TraceEvent[] {
  const out: TraceEvent[] = [];
  let offset = 0;
  for (const part of parts) {
    const length = pathLengthM(part.coords);
    const raw = part.split ? part.split.road + part.split.track + part.split.path : 0;
    const scale = raw > 0 ? length / raw : 1;
    for (const e of part.events ?? []) {
      out.push({ ...e, distanceM: offset + e.distanceM * scale, lengthM: e.lengthM * scale });
    }
    offset += length;
  }
  return out;
}

// Note indicative d'après les passages difficiles ; la réglementation et les obstacles n'y comptent pas.
export function rate(events: TraceEvent[]): Rating {
  const hard = events.filter((e) => KIND_INFO[e.kind].group === 'difficulty');
  const sum = (level: Level) => hard.filter((e) => e.level === level).reduce((total, e) => total + e.lengthM, 0);
  const count = (level: Level) => hard.filter((e) => e.level === level).length;

  if (sum(3) >= 200 || count(3) >= 4) return 'extreme';
  if (count(3) >= 1 || sum(2) >= 500) return 'hard';
  if (count(2) >= 1 || sum(1) >= 500) return 'medium';
  return 'easy';
}

export interface EventGroup {
  kind: EventKind;
  level: Level;
  count: number;
  lengthM: number;
  label: string;
  items: TraceEvent[];
}

// Regroupe par nature pour l'affichage : « Barrière × 2 », « Pente × 3 ».
export function groupEvents(events: TraceEvent[]): EventGroup[] {
  const groups = new Map<EventKind, TraceEvent[]>();
  for (const e of events) groups.set(e.kind, [...(groups.get(e.kind) ?? []), e]);

  return [...groups.entries()]
    .map(([kind, items]) => {
      const worst = items.reduce((a, b) => (b.level > a.level ? b : a));
      return {
        kind,
        level: worst.level,
        count: items.length,
        lengthM: items.reduce((total, e) => total + e.lengthM, 0),
        label: items.length === 1 ? worst.label : `${KIND_INFO[kind].label} : ${items.length} passages`,
        items: items.sort((a, b) => a.distanceM - b.distanceM),
      };
    })
    .sort((a, b) => b.level - a.level || b.count - a.count);
}
