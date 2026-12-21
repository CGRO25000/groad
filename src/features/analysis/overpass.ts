import { simplifyLine } from '@/features/navigation/path';
import { fetchElevations } from '@/features/elevation/terrarium';
import { onlineFetch } from '@/features/offline/offlineMode';
import { trackLines } from '@/features/recording/stats';
import type { Track, TrackAnalysis } from '@/features/recording/types';
import { chooseStepM, densify, pathLengthM } from '@/features/routes/geometry';
import { smooth } from '@/features/routes/stats';
import type { Activity } from '@/features/routes/types';
import type { SurfaceSplit } from '@/features/routing/types';
import { addToSplit, emptySplit } from '@/features/routing/surfaces';
import type { LngLat } from '@/lib/geo';
import { mergeRuns, rate, steepEvents, type Run } from './events';
import { OVERPASS_URL } from './endpoint';
import { assessNode, assessWay, classifyWayTags, tagsToString, type Tags } from './osmTags';
import type { TraceEvent } from './types';

export class OverpassError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OverpassError';
  }
}

export interface OsmWay {
  id: number;
  tags: Tags;
  geometry: LngLat[];
}

export interface OsmNode {
  id: number;
  tags: Tags;
  lngLat: LngLat;
}

const POINTS_PER_QUERY = 120;
const MAX_QUERIES = 12;
const WAY_RADIUS_M = 30;
const NODE_RADIUS_M = 20;

export function buildQuery(points: LngLat[]): string {
  const around = points.map(([lng, lat]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(',');
  return (
    `[out:json][timeout:60];(` +
    `way(around:${WAY_RADIUS_M},${around})["highway"];` +
    `node(around:${NODE_RADIUS_M},${around})["barrier"];` +
    `node(around:${NODE_RADIUS_M},${around})["ford"];` +
    `);out tags geom;`
  );
}

interface OverpassElement {
  type: 'way' | 'node';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Tags;
  geometry?: { lat: number; lon: number }[];
}

export function parseOverpass(json: unknown): { ways: OsmWay[]; nodes: OsmNode[] } {
  const ways: OsmWay[] = [];
  const nodes: OsmNode[] = [];
  for (const e of (json as { elements?: OverpassElement[] } | null)?.elements ?? []) {
    if (e.type === 'way' && e.geometry && e.tags) {
      ways.push({ id: e.id, tags: e.tags, geometry: e.geometry.map((p): LngLat => [p.lon, p.lat]) });
    } else if (e.type === 'node' && typeof e.lat === 'number' && typeof e.lon === 'number' && e.tags) {
      nodes.push({ id: e.id, tags: e.tags, lngLat: [e.lon, e.lat] });
    }
  }
  return { ways, nodes };
}

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

export async function post(query: string, signal: AbortSignal): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await onlineFetch(OVERPASS_URL, { method: 'POST', body: new URLSearchParams({ data: query }), signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new OverpassError('Service OpenStreetMap injoignable : l’analyse demande une connexion Internet.');
    }
    if (res.ok) return res.json();
    // Le service public est parfois saturé : on réessaie un peu plus tard.
    if ([429, 502, 503, 504].includes(res.status) && attempt < 2) {
      await delay(2500 * (attempt + 1), signal);
      continue;
    }
    throw new OverpassError(`Le service OpenStreetMap n’a pas pu répondre (${res.status}). Réessayez dans un moment.`);
  }
}

// Voies et obstacles autour de la trace, par requêtes successives sur des portions de la trace simplifiée.
export async function fetchOsm(
  coords: LngLat[],
  signal: AbortSignal,
  onProgress?: (done: number, total: number) => void,
): Promise<{ ways: OsmWay[]; nodes: OsmNode[] }> {
  const points = simplifyLine(coords, 15);
  const chunks: LngLat[][] = [];
  for (let i = 0; i < points.length - 1; i += POINTS_PER_QUERY - 1) chunks.push(points.slice(i, i + POINTS_PER_QUERY));
  if (chunks.length > MAX_QUERIES) throw new OverpassError('Trace trop longue pour être analysée en une fois.');

  const ways = new Map<number, OsmWay>();
  const nodes = new Map<number, OsmNode>();
  for (const [i, chunk] of chunks.entries()) {
    onProgress?.(i, chunks.length);
    const found = parseOverpass(await post(buildQuery(chunk), signal));
    for (const w of found.ways) ways.set(w.id, w);
    for (const n of found.nodes) nodes.set(n.id, n);
  }
  onProgress?.(chunks.length, chunks.length);
  return { ways: [...ways.values()], nodes: [...nodes.values()] };
}

const M_PER_DEG = 111_195;
const SAMPLE_M = 10;
const MATCH_M = 30;
// Une voie déjà suivie est gardée tant qu'une autre n'est pas nettement plus proche (carrefours, voies parallèles).
const STICKY_M = 8;
const CELL_M = 60;

interface Segment {
  way: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface TraceMatch {
  split: SurfaceSplit;
  // Longueur de la trace sans voie OSM à proximité.
  unknownM: number;
  events: TraceEvent[];
}

// Rapproche la trace des voies OSM : type de voie sur chaque portion, passages notables, obstacles.
export function matchTrace(coords: LngLat[], allWays: OsmWay[], nodes: OsmNode[], activity: Activity): TraceMatch {
  const split: SurfaceSplit = emptySplit();
  if (coords.length < 2) return { split, unknownM: 0, events: [] };

  // Trottoirs et passages piétons longent les routes sans en être : ils fausseraient le rapprochement.
  const ways = allWays.filter((w) => activity === 'rando' || (w.tags.footway !== 'sidewalk' && w.tags.footway !== 'crossing'));

  const [lng0, lat0] = coords[0];
  const kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
  const plane = ([lng, lat]: LngLat): [number, number] => [(lng - lng0) * kx, (lat - lat0) * M_PER_DEG];

  const grid = new Map<string, Segment[]>();
  const cellOf = (v: number) => Math.floor(v / CELL_M);
  ways.forEach((way, index) => {
    for (let i = 0; i + 1 < way.geometry.length; i++) {
      const [ax, ay] = plane(way.geometry[i]);
      const [bx, by] = plane(way.geometry[i + 1]);
      const segment: Segment = { way: index, ax, ay, bx, by };
      for (let cx = cellOf(Math.min(ax, bx)); cx <= cellOf(Math.max(ax, bx)); cx++) {
        for (let cy = cellOf(Math.min(ay, by)); cy <= cellOf(Math.max(ay, by)); cy++) {
          const key = `${cx},${cy}`;
          const cell = grid.get(key);
          if (cell) cell.push(segment);
          else grid.set(key, [segment]);
        }
      }
    }
  });

  const dense = densify(coords, SAMPLE_M);
  const samples = dense.coords.map(plane);

  // Voie retenue pour chaque échantillon : la plus proche, en restant sur la même si elle l'est presque autant.
  const assigned: (number | null)[] = [];
  let previous: number | null = null;
  for (const [x, y] of samples) {
    const best = new Map<number, number>();
    for (let cx = cellOf(x) - 1; cx <= cellOf(x) + 1; cx++) {
      for (let cy = cellOf(y) - 1; cy <= cellOf(y) + 1; cy++) {
        for (const s of grid.get(`${cx},${cy}`) ?? []) {
          const dx = s.bx - s.ax;
          const dy = s.by - s.ay;
          const len2 = dx * dx + dy * dy;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / len2));
          const d = Math.hypot(x - (s.ax + t * dx), y - (s.ay + t * dy));
          if (d < (best.get(s.way) ?? Infinity)) best.set(s.way, d);
        }
      }
    }
    let pick: number | null = null;
    let pickDist = MATCH_M;
    for (const [way, d] of best) {
      if (d < pickDist) {
        pick = way;
        pickDist = d;
      }
    }
    if (previous !== null && pick !== previous && best.has(previous) && best.get(previous)! <= pickDist + STICKY_M) pick = previous;
    assigned.push(pick);
    previous = pick;
  }

  let unknownM = 0;
  const runs: Run[] = [];
  let runStart = 0;
  for (let i = 0; i < assigned.length; i++) {
    const length = i === 0 ? 0 : dense.dist[i] - dense.dist[i - 1];
    const way = assigned[i];
    if (way === null) unknownM += length;
    else addToSplit(split, classifyWayTags(tagsToString(ways[way].tags)), length);

    const endsRun = i === assigned.length - 1 || assigned[i + 1] !== way;
    if (endsRun) {
      if (way !== null) {
        const findings = assessWay(ways[way].tags, activity);
        if (findings.length > 0) {
          runs.push({
            fromM: dense.dist[Math.max(0, runStart - 1)],
            toM: dense.dist[i],
            at: dense.coords[Math.floor((runStart + i) / 2)],
            findings,
          });
        }
      }
      runStart = i + 1;
    }
  }

  for (const node of nodes) {
    const [nx, ny] = plane(node.lngLat);
    let nearest = -1;
    let nearestDist = NODE_RADIUS_M;
    samples.forEach(([x, y], i) => {
      const d = Math.hypot(x - nx, y - ny);
      if (d < nearestDist) {
        nearest = i;
        nearestDist = d;
      }
    });
    const findings = assessNode(node.tags, activity);
    if (nearest >= 0 && findings.length > 0) {
      runs.push({ fromM: dense.dist[nearest], toM: dense.dist[nearest], at: node.lngLat, findings });
    }
  }

  runs.sort((a, b) => a.fromM - b.fromM);
  return { split, unknownM, events: mergeRuns(runs) };
}

// Analyse une trace enregistrée : voies et obstacles d'après OpenStreetMap, pentes d'après les tuiles d'altitude.
export async function analyzeTrack(
  track: Track,
  signal: AbortSignal,
  onProgress?: (done: number, total: number) => void,
): Promise<TrackAnalysis> {
  const coords = trackLines(track.points, track.breaks).flat();
  const { ways, nodes } = await fetchOsm(coords, signal, onProgress);
  const match = matchTrace(coords, ways, nodes, track.activity);

  let steep: TraceEvent[] = [];
  let slopes = true;
  try {
    const dense = densify(coords, chooseStepM(pathLengthM(coords)));
    const ele = await fetchElevations(dense.coords, signal);
    steep = steepEvents(dense.coords, dense.dist, smooth(ele), track.activity);
  } catch (error) {
    if (signal.aborted) throw error;
    slopes = false;
  }

  const events = [...match.events, ...steep].sort((a, b) => a.distanceM - b.distanceM);
  return { at: Date.now(), split: match.split, unknownM: match.unknownM, events, rating: rate(events), slopes };
}
