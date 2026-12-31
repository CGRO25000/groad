import { cumulativeM, haversineM, type LngLat } from '@/lib/geo';
import type { TripWaypoint } from './types';

const M_PER_DEG = 111_195;
// Un lieu à cette distance de la fin d'une journée en est le dernier point.
const BOUNDARY_M = 150;
// Marge de recul quand on cherche un lieu après le précédent : le tracé peut avoir bougé de quelques mètres.
const BACK_M = 100;

export interface Placement {
  // Rang du lieu dans la liste du voyage.
  index: number;
  // Distance depuis le départ du voyage, le long du tracé des étapes.
  alongM: number;
  // Écart entre le lieu et le tracé.
  offM: number;
  // Journée (0 = première) qui contient le lieu.
  day: number;
}

export interface JoinedLines {
  line: LngLat[];
  cum: number[];
  // Distance cumulée à la fin de chaque journée.
  ends: number[];
}

// Tracés des journées mis bout à bout.
export function joinLines(lines: LngLat[][]): JoinedLines {
  const line: LngLat[] = [];
  const ends: number[] = [];
  const ranges: number[] = [];
  for (const l of lines) {
    line.push(...l);
    ranges.push(line.length - 1);
  }
  const cum = cumulativeM(line);
  for (const last of ranges) ends.push(cum[Math.max(0, last)] ?? 0);
  return { line, cum, ends };
}

interface Found {
  alongM: number;
  offM: number;
}

// Point du tracé le plus proche, entre deux distances.
function project(line: LngLat[], cum: number[], point: LngLat, fromM: number, toM: number): Found {
  const ky = M_PER_DEG;
  const kx = M_PER_DEG * Math.cos((point[1] * Math.PI) / 180);
  let best: Found | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    if (cum[i + 1] < fromM || cum[i] > toM) continue;
    const ax = (line[i][0] - point[0]) * kx;
    const ay = (line[i][1] - point[1]) * ky;
    const dx = (line[i + 1][0] - point[0]) * kx - ax;
    const dy = (line[i + 1][1] - point[1]) * ky - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const alongM = cum[i] + t * (cum[i + 1] - cum[i]);
    if (alongM < fromM || alongM > toM) continue;
    const offM = Math.hypot(ax + t * dx, ay + t * dy);
    if (!best || offM < best.offM) best = { alongM, offM };
  }
  return best ?? { alongM: Math.min(Math.max(fromM, 0), cum[cum.length - 1] ?? 0), offM: Infinity };
}

const dayAt = (ends: number[], alongM: number): number => {
  const k = ends.findIndex((end) => alongM <= end + BOUNDARY_M);
  return k < 0 ? Math.max(0, ends.length - 1) : k;
};

// Où se trouve chaque lieu du voyage sur le tracé des étapes : le départ au début, l'arrivée à la fin, les autres dans l'ordre de la liste.
export function placeWaypoints(lines: LngLat[][], waypoints: TripWaypoint[]): Placement[] {
  const joined = joinLines(lines);
  const total = joined.cum[joined.cum.length - 1] ?? 0;
  if (joined.line.length < 2 || joined.ends.length === 0) return waypoints.map((_, index) => ({ index, alongM: 0, offM: Infinity, day: 0 }));
  let after = 0;
  return waypoints.map((w, index) => {
    if (index === 0) return { index, alongM: 0, offM: haversineM(w.lngLat, joined.line[0]), day: 0 };
    if (index === waypoints.length - 1) return { index, alongM: total, offM: haversineM(w.lngLat, joined.line[joined.line.length - 1]), day: joined.ends.length - 1 };
    const found = project(joined.line, joined.cum, w.lngLat, Math.max(0, after - BACK_M), total);
    after = Math.max(after, found.alongM);
    return { index, alongM: found.alongM, offM: found.offM, day: dayAt(joined.ends, found.alongM) };
  });
}

// Lieux intermédiaires de chaque journée (rangs dans la liste du voyage), dans l'ordre du trajet.
export function waypointsByDay(lines: LngLat[][], waypoints: TripWaypoint[]): number[][] {
  const byDay: number[][] = lines.map(() => []);
  if (waypoints.length < 3 || lines.length === 0) return byDay;
  for (const p of placeWaypoints(lines, waypoints)) {
    if (p.index === 0 || p.index === waypoints.length - 1) continue;
    byDay[Math.min(p.day, byDay.length - 1)].push(p.index);
  }
  return byDay;
}

// Rang où insérer un nouveau lieu situé sur la journée donnée, pour que le trajet le traverse dans l'ordre.
export function insertionIndex(lines: LngLat[][], waypoints: TripWaypoint[], point: LngLat, day: number): number {
  if (waypoints.length < 2) return waypoints.length;
  const joined = joinLines(lines);
  if (joined.line.length < 2 || joined.ends.length === 0) return waypoints.length - 1;
  const d = Math.min(Math.max(0, day), joined.ends.length - 1);
  const found = project(joined.line, joined.cum, point, d === 0 ? 0 : joined.ends[d - 1], joined.ends[d]);
  const placed = placeWaypoints(lines, waypoints);
  for (let i = 1; i < waypoints.length - 1; i++) if (placed[i].alongM > found.alongM) return i;
  return waypoints.length - 1;
}
