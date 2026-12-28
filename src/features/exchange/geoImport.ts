import { newIdentity } from '@/features/identity/assign';
import { simplifyIndexes } from '@/features/navigation/path';
import type { PoiKind } from '@/features/poi/poi';
import { computeTrackStats } from '@/features/recording/stats';
import type { Track } from '@/features/recording/types';
import { chooseStepM, densify, pathLengthM } from '@/features/routes/geometry';
import { computeStats } from '@/features/routes/stats';
import type { Activity, Route } from '@/features/routes/types';
import { haversineM, type LngLat } from '@/lib/geo';
import type { ParsedLine, ParsedTrack, ParsedWaypoint } from './geoFiles';

// Au-delà, un parcours serait lourd à afficher et à stocker : la ligne est simplifiée (quelques mètres d'écart).
const MAX_ROUTE_POINTS = 8000;

// Véhicule probable d'après le type d'activité déclaré par le fichier.
export function guessActivity(kind: string | undefined): Activity | undefined {
  if (!kind) return undefined;
  const k = kind.toLowerCase();
  if (/(moto|enduro|trial)/.test(k)) return 'moto';
  if (/(quad|atv)/.test(k)) return 'quad';
  if (/(bike|cycl|mtb|vtt|v\u00e9lo|velo|gravel)/.test(k)) return 'vtt';
  if (/(hik|walk|trek|rando|run|foot|trail)/.test(k)) return 'rando';
  if (/(driv|car|4x4|offroad|off-road)/.test(k)) return '4x4';
  return undefined;
}

const POI_WORDS: [RegExp, PoiKind][] = [
  [/(fuel|essence|tankstelle|diesel|station[- ]service)/i, 'fuel'],
  [/(water|eau|fontaine|source|brunnen|wasser)/i, 'water'],
  [/(camp|bivouac|bivouak)/i, 'camp'],
  [/(hotel|h\u00f4tel|g\u00eete|gite|hostel|refuge|cabane|hut|auberge)/i, 'lodging'],
  [/(view|vue|panorama|belv\u00e9d\u00e8re|belvedere|aussicht)/i, 'view'],
  [/(parking|parkplatz)/i, 'parking'],
  [/(restaurant|caf\u00e9|cafe|bar|pizzeria|buvette)/i, 'food'],
  [/(shop|magasin|coop|migros|boulangerie|\u00e9picerie|epicerie|supermarch)/i, 'shop'],
];

export function poiKindOf(text: string): PoiKind {
  return POI_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? 'other';
}

export function toTrack(parsed: ParsedTrack, activity: Activity, newId: () => string, now: number): Track {
  const startedAt = parsed.points[0][3];
  return {
    id: newId(),
    name: parsed.name,
    activity,
    points: parsed.points,
    breaks: parsed.breaks,
    stats: computeTrackStats(parsed.points, parsed.breaks),
    identity: newIdentity(),
    startedAt,
    // Datée de la sortie elle-même : l'ordre de la liste suit les dates réelles.
    createdAt: Math.min(startedAt, now),
    updatedAt: now,
  };
}

function simplified(line: ParsedLine): { coords: LngLat[]; ele: (number | null)[] } {
  let { coords, ele } = line;
  let tolerance = 3;
  while (coords.length > MAX_ROUTE_POINTS) {
    const keep = simplifyIndexes(coords, tolerance);
    coords = keep.map((i) => coords[i]);
    ele = keep.map((i) => ele[i]);
    tolerance *= 2;
  }
  return { coords, ele };
}

// Altitudes manquantes comblées par interpolation ; null si trop peu de points en ont une.
function fillElevations(ele: (number | null)[]): number[] | null {
  const known = ele.filter((v) => v !== null).length;
  if (known < Math.max(2, ele.length * 0.8)) return null;
  const out = [...ele] as (number | null)[];
  let prev = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i] === null) continue;
    for (let j = prev + 1; j < i; j++) out[j] = prev < 0 ? out[i] : out[prev]! + ((out[i]! - out[prev]!) * (j - prev)) / (i - prev);
    prev = i;
  }
  for (let j = prev + 1; j < out.length; j++) out[j] = out[prev];
  return out as number[];
}

// Altitudes ramenées au pas d'échantillonnage du profil d'un parcours (voir densify).
function profileOf(coords: LngLat[], ele: number[]): { stepM: number; ele: number[] } {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversineM(coords[i - 1], coords[i]));
  const stepM = chooseStepM(cum[cum.length - 1]);
  const { dist } = densify(coords, stepM);
  let i = 1;
  const sampled = dist.map((d) => {
    while (i < cum.length - 1 && cum[i] < d) i++;
    const span = cum[i] - cum[i - 1] || 1;
    const t = Math.min(1, Math.max(0, (d - cum[i - 1]) / span));
    return Math.round((ele[i - 1] + (ele[i] - ele[i - 1]) * t) * 10) / 10;
  });
  return { stepM, ele: sampled };
}

function nearestM(coords: LngLat[], at: LngLat): number {
  let best = Infinity;
  for (const c of coords) best = Math.min(best, haversineM(c, at));
  return best;
}

// Parcours à partir d'une ligne sans horaires : le tracé importé est gardé tel quel (un seul tronçon), les points de passage sont le départ, l'arrivée et, sur une boucle, deux points intermédiaires.
export function toRoute(line: ParsedLine, waypoints: ParsedWaypoint[], activity: Activity, newId: () => string, now: number): Route {
  const { coords, ele } = simplified(line);
  const last = coords.length - 1;
  const totalM = pathLengthM(coords);
  const closed = totalM > 1000 && haversineM(coords[0], coords[last]) < Math.min(150, totalM * 0.02);

  const cut = closed ? [0, Math.round(last / 3), Math.round((2 * last) / 3), last] : [0, last];
  const points = cut.slice(0, closed ? 3 : 2).map((i) => coords[i]);
  const legs = cut.slice(1).map((end, k) => ({ coords: coords.slice(cut[k], end + 1), split: null }));

  const filled = fillElevations(ele);
  const profile = filled ? profileOf(coords, filled) : null;

  const pois = waypoints
    .filter((w) => nearestM(coords, w.lngLat) <= 3000)
    .slice(0, 30)
    .map((w, i) => ({ id: `poi-${i}`, kind: poiKindOf(`${w.name} ${w.note ?? ''}`), name: w.name, lngLat: w.lngLat, note: w.note }));

  return {
    id: newId(),
    name: line.name,
    activity,
    points,
    closed,
    legs,
    pois: pois.length > 0 ? pois : undefined,
    identity: newIdentity(),
    stats: computeStats(coords, activity, profile?.ele ?? null),
    profile,
    createdAt: now,
    updatedAt: now,
  };
}
