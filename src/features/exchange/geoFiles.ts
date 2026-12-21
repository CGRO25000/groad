import type { TrackPoint } from '@/features/recording/types';
import type { LngLat } from '@/lib/geo';
import { child, childrenNamed, descendants, parseXml, textOf, XmlError, type XmlNode } from './xml';

export class GeoFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeoFileError';
  }
}

// Trace enregistrée avec des horaires (GPX trkpt/time, KML gx:Track/when) : devient une trace de l'application.
export interface ParsedTrack {
  name: string;
  points: TrackPoint[];
  breaks: number[];
  // Type d'activité déclaré par le fichier (« cycling », « hiking »…), s'il y en a un.
  kind?: string;
}

// Ligne sans horaires (itinéraire, trace sans heure, KML LineString) : devient un parcours.
export interface ParsedLine {
  name: string;
  coords: LngLat[];
  // Altitude de chaque point (null si absente).
  ele: (number | null)[];
  kind?: string;
}

export interface ParsedWaypoint {
  name: string;
  lngLat: LngLat;
  note?: string;
}

export interface ParsedGeoFile {
  format: 'gpx' | 'kml' | 'link';
  tracks: ParsedTrack[];
  lines: ParsedLine[];
  waypoints: ParsedWaypoint[];
}

const MAX_POINTS = 300_000;
const MAX_ITEMS = 25;

function lngLat(lon: unknown, lat: unknown): LngLat | null {
  const x = typeof lon === 'string' ? Number.parseFloat(lon) : Number.NaN;
  const y = typeof lat === 'string' ? Number.parseFloat(lat) : Number.NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90) return null;
  return [x, y];
}

const number = (text: string): number | null => {
  const v = Number.parseFloat(text);
  return Number.isFinite(v) ? v : null;
};

const clip = (text: string, max: number): string => text.trim().slice(0, max);

interface RawPoint {
  at: LngLat;
  ele: number | null;
  time: number | null;
}

// Au moins 80 % des points datés, dans l'ordre : de vrais horaires, pas des dates de façade.
function hasRealTimes(points: RawPoint[]): boolean {
  if (points.length < 2) return false;
  const timed = points.filter((p) => p.time !== null);
  if (timed.length < points.length * 0.8) return false;
  let backwards = 0;
  for (let i = 1; i < timed.length; i++) if (timed[i].time! < timed[i - 1].time!) backwards++;
  return backwards <= timed.length * 0.01 && timed[timed.length - 1].time! > timed[0].time!;
}

// Retire un point si deux horaires se suivent à l'envers, et date les points sans heure par interpolation.
function fillTimes(points: RawPoint[]): TrackPoint[] {
  const out: TrackPoint[] = [];
  let last = points.find((p) => p.time !== null)!.time!;
  for (const p of points) {
    const t = p.time !== null && p.time >= last ? p.time : last;
    last = t;
    out.push([p.at[0], p.at[1], p.ele, t]);
  }
  return out;
}

function addLineOrTrack(result: ParsedGeoFile, name: string, segments: RawPoint[][], kind?: string) {
  const all: RawPoint[] = [];
  for (const segment of segments) for (const p of segment) all.push(p);
  if (all.length < 2) return;
  if (result.tracks.length + result.lines.length >= MAX_ITEMS) return;
  if (hasRealTimes(all)) {
    const filled = fillTimes(all);
    const points: TrackPoint[] = [];
    const breaks: number[] = [];
    let offset = 0;
    for (const segment of segments) {
      if (segment.length === 0) continue;
      if (points.length > 0) breaks.push(points.length);
      for (let k = 0; k < segment.length; k++) points.push(filled[offset + k]);
      offset += segment.length;
    }
    result.tracks.push({ name, points, breaks, kind });
  } else {
    result.lines.push({ name, coords: all.map((p) => p.at), ele: all.map((p) => p.ele), kind });
  }
}

function gpxPoint(node: XmlNode): RawPoint | null {
  const at = lngLat(node.attrs.lon, node.attrs.lat);
  if (!at) return null;
  const time = Date.parse(textOf(child(node, 'time')));
  return { at, ele: number(textOf(child(node, 'ele'))), time: Number.isFinite(time) ? time : null };
}

function parseGpx(root: XmlNode): ParsedGeoFile {
  const result: ParsedGeoFile = { format: 'gpx', tracks: [], lines: [], waypoints: [] };
  let budget = MAX_POINTS;

  for (const trk of childrenNamed(root, 'trk')) {
    const segments = childrenNamed(trk, 'trkseg').map((seg) =>
      childrenNamed(seg, 'trkpt').flatMap((pt) => {
        const p = budget > 0 ? gpxPoint(pt) : null;
        if (p) budget--;
        return p ? [p] : [];
      }),
    );
    addLineOrTrack(result, clip(textOf(child(trk, 'name')), 80) || 'Trace importée', segments, clip(textOf(child(trk, 'type')), 30) || undefined);
  }

  for (const rte of childrenNamed(root, 'rte')) {
    const points = childrenNamed(rte, 'rtept').flatMap((pt) => {
      const p = budget > 0 ? gpxPoint(pt) : null;
      if (p) budget--;
      return p ? [{ ...p, time: null }] : [];
    });
    addLineOrTrack(result, clip(textOf(child(rte, 'name')), 80) || 'Itinéraire importé', [points], clip(textOf(child(rte, 'type')), 30) || undefined);
  }

  for (const wpt of childrenNamed(root, 'wpt').slice(0, 200)) {
    const at = lngLat(wpt.attrs.lon, wpt.attrs.lat);
    if (!at) continue;
    const name = clip(textOf(child(wpt, 'name')), 80) || clip(textOf(child(wpt, 'sym')), 40) || 'Point';
    const note = clip(textOf(child(wpt, 'desc')) || textOf(child(wpt, 'cmt')), 300);
    result.waypoints.push({ name, lngLat: at, note: note || undefined });
  }
  return result;
}

// « lng,lat,alt lng,lat,alt » (KML LineString).
function kmlCoordinates(text: string, budget: { left: number }): RawPoint[] {
  const out: RawPoint[] = [];
  for (const token of text.split(/\s+/)) {
    if (!token || budget.left <= 0) continue;
    const [lon, lat, alt] = token.split(',');
    const at = lngLat(lon, lat);
    if (!at) continue;
    budget.left--;
    out.push({ at, ele: alt === undefined ? null : number(alt), time: null });
  }
  return out;
}

function parseKml(root: XmlNode): ParsedGeoFile {
  const result: ParsedGeoFile = { format: 'kml', tracks: [], lines: [], waypoints: [] };
  const budget = { left: MAX_POINTS };

  for (const placemark of descendants(root, 'Placemark')) {
    const name = clip(textOf(child(placemark, 'name')), 80);
    const segments: RawPoint[][] = [];

    // gx:Track : horaires (when) et positions (coord « lng lat alt ») dans le même ordre.
    for (const track of descendants(placemark, 'Track')) {
      const whens = childrenNamed(track, 'when').map((w) => Date.parse(textOf(w)));
      const coords = childrenNamed(track, 'coord').map((c) => c.text.trim().split(/\s+/));
      const points: RawPoint[] = [];
      coords.forEach(([lon, lat, alt], i) => {
        const at = lngLat(lon, lat);
        if (!at || budget.left <= 0) return;
        budget.left--;
        points.push({ at, ele: alt === undefined ? null : number(alt), time: Number.isFinite(whens[i]) ? whens[i] : null });
      });
      segments.push(points);
    }

    for (const line of descendants(placemark, 'LineString')) {
      segments.push(kmlCoordinates(textOf(child(line, 'coordinates')), budget).map((p) => ({ ...p, time: null })));
    }

    if (segments.some((s) => s.length > 1)) {
      addLineOrTrack(result, name || 'Parcours importé', segments);
      continue;
    }

    for (const point of descendants(placemark, 'Point')) {
      const [p] = kmlCoordinates(textOf(child(point, 'coordinates')), budget);
      if (p && result.waypoints.length < 200) {
        result.waypoints.push({ name: name || 'Point', lngLat: p.at, note: clip(textOf(child(placemark, 'description')).replace(/<[^>]*>/g, ' '), 300) || undefined });
      }
    }
  }
  return result;
}

// Lit un fichier GPX ou KML. Lève GeoFileError s'il est illisible ou ne contient rien d'exploitable.
export function parseGeoFile(content: string): ParsedGeoFile {
  let root: XmlNode;
  try {
    root = parseXml(content);
  } catch (error) {
    throw new GeoFileError(error instanceof XmlError ? error.message : 'Fichier illisible.');
  }
  const parsed = root.name === 'gpx' ? parseGpx(root) : root.name === 'kml' ? parseKml(root) : null;
  if (!parsed) throw new GeoFileError("Ce fichier n'est ni un GPX ni un KML.");
  if (parsed.tracks.length + parsed.lines.length === 0) {
    throw new GeoFileError('Aucun tracé trouvé dans ce fichier (seulement des points ou rien).');
  }
  return parsed;
}
