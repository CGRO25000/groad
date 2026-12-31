import { AVOID_FACTOR, type Avoid } from '@/features/routing/avoid';
import type { SurfaceKind, SurfaceRun } from '@/features/routing/types';
import type { Activity } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';

// Routeur local : graphe construit sur les voies de la couche « transportation » des tuiles vectorielles (zoom 14), chemin le moins coûteux
// par A*. Les coordonnées sont des entiers « globaux » (position dans la grille de tuiles z14, 4096 unités par tuile) : deux voies se
// rejoignent exactement quand elles partagent le même couple de valeurs, y compris d'une tuile à l'autre.

export const TILE_ZOOM = 14;
export const TILE_EXTENT = 4096;
export const WORLD = 2 ** TILE_ZOOM * TILE_EXTENT;

export class LocalRouteError extends Error {
  override name = 'LocalRouteError';
}
// Une extrémité de voie à moins de cette distance (unités, environ 0,6 m chacune) d'une autre voie y est raccordée.
const SNAP_UNITS = 3;
const GRID_CELL = 16;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;

export interface RawWay {
  pts: [number, number][];
  cls: string;
  subclass?: string;
  surface?: string;
  access?: string;
  oneway?: number;
  foot?: string;
  bicycle?: string;
  // Voie à péage, et voie express (motorroad) : traitées comme des autoroutes quand elles sont évitées.
  toll?: boolean;
  expressway?: boolean;
}

export const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'path'] as const;

export function toGlobal([lng, lat]: LngLat): [number, number] {
  const latR = (lat * Math.PI) / 180;
  return [((lng + 180) / 360) * WORLD, ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * WORLD];
}

export function toLngLat(x: number, y: number): LngLat {
  const lng = (x / WORLD) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD))) * 180) / Math.PI;
  return [lng, lat];
}

// Mètres par unité à la hauteur y (la projection étire pareillement les deux axes).
export function metersPerUnit(y: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((toLngLat(0, y)[1] * Math.PI) / 180)) / WORLD;
}

export interface Usage {
  // Multiplicateur de coût : 1 = voie idéale pour ce véhicule.
  factor: number;
  // Sens autorisé : 0 = deux sens, 1 = sens de la géométrie, -1 = sens inverse.
  oneway: 0 | 1 | -1;
  kind: SurfaceKind;
}

const MOTOR_FACTOR: Record<string, number> = { motorway: 3.5, trunk: 3, primary: 1.8, secondary: 1.4, tertiary: 1.25, minor: 1.15, service: 1.3, track: 1 };
// Moto en quête de virages : les petites routes sont les moins chères, les grands axes rectilignes les plus chers.
const CURVY_MOTOR_FACTOR: Record<string, number> = { motorway: 8, trunk: 5, primary: 2.6, secondary: 1.1, tertiary: 1, minor: 1.05, service: 2, track: 1.3 };
const BIKE_FACTOR: Record<string, number> = { primary: 4, secondary: 2.2, tertiary: 1.5, minor: 1.2, service: 1.2, track: 1 };
const FOOT_FACTOR: Record<string, number> = { primary: 4, secondary: 2.2, tertiary: 1.5, minor: 1.25, service: 1.3, track: 1, path: 1 };

function surfaceKind(w: RawWay): SurfaceKind {
  if (w.cls === 'track') return 'track';
  if (w.cls === 'path') return 'path';
  return w.surface === 'unpaved' ? 'track' : 'road';
}

// Une voie est-elle utilisable par ce véhicule, et à quel coût ? null = à éviter absolument (accès fermé, interdit, non carrossable).
export function wayUsage(w: RawWay, activity: Activity, avoid?: Avoid): Usage | null {
  if (w.access === 'no' || w.access === 'private') return null;
  const kind = surfaceKind(w);
  const sub = w.subclass ?? '';

  if (activity === '4x4' || activity === 'moto' || activity === 'quad') {
    let factor = (activity === 'moto' && avoid?.curvy ? CURVY_MOTOR_FACTOR : MOTOR_FACTOR)[w.cls];
    if (factor === undefined) return null;
    // Évitées, ces voies restent possibles (à un coût élevé) : sans elles, certains trajets n'existeraient pas.
    if (avoid?.motorways && (w.cls === 'motorway' || w.expressway)) factor *= AVOID_FACTOR;
    if (avoid?.tolls && w.toll) factor *= AVOID_FACTOR;
    return { factor, oneway: w.oneway === 1 ? 1 : w.oneway === -1 ? -1 : 0, kind };
  }
  if (activity === 'vtt') {
    if (w.bicycle === 'no' || w.bicycle === 'private') return null;
    if (w.cls === 'path') {
      if (sub === 'steps') return null;
      if (sub === 'footway' || sub === 'pedestrian') return ['yes', 'designated', 'permissive'].includes(w.bicycle ?? '') ? { factor: 1.4, oneway: 0, kind } : null;
      return { factor: 1.1, oneway: 0, kind };
    }
    const factor = BIKE_FACTOR[w.cls];
    return factor === undefined ? null : { factor, oneway: 0, kind };
  }
  if (w.foot === 'no' || w.foot === 'private') return null;
  const factor = FOOT_FACTOR[w.cls];
  return factor === undefined ? null : { factor: w.cls === 'path' && sub === 'steps' ? 1.3 : factor, oneway: 0, kind };
}

const keyOf = (x: number, y: number) => x * WORLD + y;

// Raccorde les voies qui se rejoignent sans point commun : la simplification des tuiles retire souvent le sommet d'une voie qui en traverse une autre.
export function nodeWays(ways: RawWay[]): RawWay[] {
  const owners = new Map<number, number>();
  for (const w of ways) {
    const seen = new Set<number>();
    for (const [x, y] of w.pts) seen.add(keyOf(x, y));
    for (const k of seen) owners.set(k, (owners.get(k) ?? 0) + 1);
  }

  const grid = new Map<number, [number, number][]>();
  const cellKey = (cx: number, cy: number) => cx * 4_194_304 + cy;
  ways.forEach((w, wi) => {
    for (let si = 0; si < w.pts.length - 1; si++) {
      const [ax, ay] = w.pts[si];
      const [bx, by] = w.pts[si + 1];
      for (let cx = Math.floor(Math.min(ax, bx) / GRID_CELL); cx <= Math.floor(Math.max(ax, bx) / GRID_CELL); cx++) {
        for (let cy = Math.floor(Math.min(ay, by) / GRID_CELL); cy <= Math.floor(Math.max(ay, by) / GRID_CELL); cy++) {
          const k = cellKey(cx, cy);
          const list = grid.get(k);
          if (list) list.push([wi, si]);
          else grid.set(k, [[wi, si]]);
        }
      }
    }
  });

  const inserts = new Map<number, Map<number, { t: number; p: [number, number] }[]>>();
  ways.forEach((w, wi) => {
    for (const p of [w.pts[0], w.pts[w.pts.length - 1]]) {
      if ((owners.get(keyOf(p[0], p[1])) ?? 0) >= 2) continue;
      let best: { wi: number; si: number; d: number; t: number } | null = null;
      const cx0 = Math.floor(p[0] / GRID_CELL);
      const cy0 = Math.floor(p[1] / GRID_CELL);
      for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
        for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) {
          for (const [oi, si] of grid.get(cellKey(cx, cy)) ?? []) {
            if (oi === wi) continue;
            const [ax, ay] = ways[oi].pts[si];
            const [bx, by] = ways[oi].pts[si + 1];
            const dx = bx - ax;
            const dy = by - ay;
            const len2 = dx * dx + dy * dy;
            const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
            const d = Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy));
            if (d <= SNAP_UNITS && (best === null || d < best.d)) best = { wi: oi, si, d, t };
          }
        }
      }
      if (!best) continue;
      const perWay = inserts.get(best.wi) ?? new Map<number, { t: number; p: [number, number] }[]>();
      const list = perWay.get(best.si) ?? [];
      list.push({ t: best.t, p });
      perWay.set(best.si, list);
      inserts.set(best.wi, perWay);
    }
  });
  if (inserts.size === 0) return ways;

  return ways.map((w, wi) => {
    const perWay = inserts.get(wi);
    if (!perWay) return w;
    const pts: [number, number][] = [];
    w.pts.forEach((p, i) => {
      pts.push(p);
      for (const ins of [...(perWay.get(i) ?? [])].sort((a, b) => a.t - b.t)) {
        const last = pts[pts.length - 1];
        if (last[0] !== ins.p[0] || last[1] !== ins.p[1]) pts.push(ins.p);
      }
    });
    return { ...w, pts };
  });
}

export interface Edge {
  to: number;
  // Coût (mètres pondérés par le type de voie) et longueur réelle (m).
  cost: number;
  m: number;
  kind: SurfaceKind;
}

export interface Graph {
  xs: number[];
  ys: number[];
  adj: Edge[][];
  // Nœuds qui appartiennent à une voie utilisable (même s'il n'en part aucune arrête, dans un sens unique).
  used: boolean[];
}

export function buildGraph(rawWays: RawWay[], activity: Activity, avoid?: Avoid): Graph {
  const usable = rawWays.filter((w) => w.pts.length >= 2 && wayUsage(w, activity, avoid) !== null);
  const ways = nodeWays(usable);
  const index = new Map<number, number>();
  const xs: number[] = [];
  const ys: number[] = [];
  const adj: Edge[][] = [];
  const used: boolean[] = [];
  const node = (x: number, y: number) => {
    const k = keyOf(x, y);
    let i = index.get(k);
    if (i === undefined) {
      i = xs.length;
      index.set(k, i);
      xs.push(x);
      ys.push(y);
      adj.push([]);
      used.push(true);
    }
    return i;
  };

  for (const w of ways) {
    const usage = wayUsage(w, activity, avoid)!;
    for (let i = 1; i < w.pts.length; i++) {
      const [ax, ay] = w.pts[i - 1];
      const [bx, by] = w.pts[i];
      if (ax === bx && ay === by) continue;
      const m = Math.hypot(bx - ax, by - ay) * metersPerUnit((ay + by) / 2);
      const a = node(ax, ay);
      const b = node(bx, by);
      if (usage.oneway !== -1) adj[a].push({ to: b, cost: m * usage.factor, m, kind: usage.kind });
      if (usage.oneway !== 1) adj[b].push({ to: a, cost: m * usage.factor, m, kind: usage.kind });
    }
  }
  return { xs, ys, adj, used };
}

// Nœud du graphe (relié à quelque chose) le plus proche d'un point, à moins de maxM mètres.
export function nearestNode(g: Graph, at: LngLat, maxM: number): number | null {
  const [px, py] = toGlobal(at);
  const mpu = metersPerUnit(py);
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < g.xs.length; i++) {
    if (!g.used[i]) continue;
    const d = Math.hypot(g.xs[i] - px, g.ys[i] - py);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best >= 0 && bestD * mpu <= maxM ? best : null;
}

export interface LocalRoute {
  coords: LngLat[];
  surface: SurfaceRun[];
  distanceM: number;
}

class MinHeap {
  private items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(f: number, node: number) {
    const a = this.items;
    a.push([f, node]);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent][0] <= a[i][0]) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop(): [number, number] {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

// Plus court chemin pondéré (A*) entre deux nœuds ; null si le graphe ne les relie pas.
export function shortestPath(g: Graph, from: number, to: number): LocalRoute | null {
  const n = g.xs.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const prevEdge: (Edge | null)[] = new Array(n).fill(null);
  const mpu = metersPerUnit(g.ys[to]);
  const h = (i: number) => Math.hypot(g.xs[i] - g.xs[to], g.ys[i] - g.ys[to]) * mpu;

  const heap = new MinHeap();
  dist[from] = 0;
  heap.push(h(from), from);
  while (heap.size > 0) {
    const [, u] = heap.pop();
    if (u === to) break;
    for (const e of g.adj[u]) {
      const alt = dist[u] + e.cost;
      if (alt < dist[e.to]) {
        dist[e.to] = alt;
        prev[e.to] = u;
        prevEdge[e.to] = e;
        heap.push(alt + h(e.to), e.to);
      }
    }
  }
  if (!Number.isFinite(dist[to])) return null;

  const order: number[] = [];
  for (let at = to; at !== -1; at = prev[at]) order.push(at);
  order.reverse();
  const coords = order.map((i) => toLngLat(g.xs[i], g.ys[i]));
  const surface: SurfaceRun[] = [];
  let distanceM = 0;
  for (let k = 1; k < order.length; k++) {
    const edge = prevEdge[order[k]]!;
    if (surface.length === 0 || surface[surface.length - 1][1] !== edge.kind) surface.push([distanceM, edge.kind]);
    distanceM += edge.m;
  }
  return { coords, surface, distanceM };
}
