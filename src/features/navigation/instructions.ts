import type { SurfaceRun } from '@/features/routing/types';
import { coarseOf, type CoarseSurface } from '@/features/routing/surfaces';
import { angleDiffDeg, bearingDeg } from '@/lib/geo';
import { pointAt, simplifyIndexes } from './path';
import type { Instruction, NavPath, TurnKind } from './types';

// Distance de part et d'autre d'un sommet pour mesurer l'angle d'un virage.
const LOOK_M = 30;
const MIN_TURN_DEG = 40;
// Deux virages plus proches que cela, dans le même sens, n'en forment qu'un.
const MERGE_M = 35;
const MIN_SURFACE_RUN_M = 80;
// On n'annonce pas un virage collé au départ ou à l'arrivée.
const EDGE_M = 20;

export function classifyTurn(deltaDeg: number): TurnKind | null {
  const abs = Math.abs(deltaDeg);
  if (abs < MIN_TURN_DEG) return null;
  const right = deltaDeg > 0;
  if (abs >= 165) return 'u-turn';
  if (abs >= 120) return right ? 'sharp-right' : 'sharp-left';
  if (abs >= 70) return right ? 'right' : 'left';
  return right ? 'slight-right' : 'slight-left';
}

export const TURN_TEXT: Record<TurnKind, string> = {
  'slight-left': 'Légèrement à gauche',
  left: 'Tournez à gauche',
  'sharp-left': 'Virage serré à gauche',
  'slight-right': 'Légèrement à droite',
  right: 'Tournez à droite',
  'sharp-right': 'Virage serré à droite',
  'u-turn': 'Demi-tour',
  straight: 'Continuez tout droit',
  'keep-left': 'Restez à gauche',
  'keep-right': 'Restez à droite',
  roundabout: 'Au rond-point, suivez le tracé',
  'roundabout-left': 'Au rond-point, suivez le tracé',
  'exit-left': 'Prenez la sortie à gauche',
  'exit-right': 'Prenez la sortie à droite',
  beeline: 'Suivez le tracé en ligne droite',
};

const ROUTER_TURNS: Partial<Record<number, TurnKind>> = {
  1: 'straight', 2: 'left', 3: 'slight-left', 4: 'sharp-left', 5: 'right', 6: 'slight-right', 7: 'sharp-right',
  8: 'keep-left', 9: 'keep-right', 10: 'u-turn', 11: 'u-turn', 13: 'roundabout', 14: 'roundabout-left',
  15: 'u-turn', 16: 'beeline', 17: 'exit-left', 18: 'exit-right',
};

function maneuverText(turn: TurnKind, exit: number): string {
  if ((turn === 'roundabout' || turn === 'roundabout-left') && Number.isInteger(exit) && Math.abs(exit) > 0 && Math.abs(exit) <= 20) {
    const number = Math.abs(exit);
    return `Au rond-point, prenez la ${number === 1 ? '1re' : `${number}e`} sortie`;
  }
  return TURN_TEXT[turn];
}

// Les annonces ne distinguent que route, piste et sentier : passer du gravier à la terre n'a pas à être dit.
export const SURFACE_TEXT: Record<CoarseSurface, string> = {
  road: 'Retour sur route',
  track: 'Début de piste',
  path: 'Début de sentier',
};

interface Corner {
  distanceM: number;
  deltaDeg: number;
}

// Virages détectés sur la forme du tracé : angle entre le cap juste avant et juste après chaque sommet significatif.
function findCorners(path: NavPath): Corner[] {
  const corners: Corner[] = [];
  for (const i of simplifyIndexes(path.coords, 5)) {
    const vertex = path.coords[i];
    const d = path.cum[i];
    if (d < EDGE_M || path.totalM - d < EDGE_M) continue;
    const before = pointAt(path, Math.max(0, d - LOOK_M));
    const after = pointAt(path, Math.min(path.totalM, d + LOOK_M));
    const delta = angleDiffDeg(bearingDeg(before, vertex), bearingDeg(vertex, after));
    if (Math.abs(delta) >= MIN_TURN_DEG) corners.push({ distanceM: d, deltaDeg: delta });
  }

  // Regroupe les sommets voisins de même sens en gardant le plus marqué.
  const merged: Corner[] = [];
  for (const corner of corners) {
    const prev = merged[merged.length - 1];
    if (prev && corner.distanceM - prev.distanceM <= MERGE_M && Math.sign(corner.deltaDeg) === Math.sign(prev.deltaDeg)) {
      if (Math.abs(corner.deltaDeg) > Math.abs(prev.deltaDeg)) merged[merged.length - 1] = corner;
    } else {
      merged.push(corner);
    }
  }
  return merged;
}

// Changements de type de voie, sans les très courts passages qui ne méritent pas d'annonce.
function surfaceChanges(runs: SurfaceRun[], totalM: number): { distanceM: number; kind: CoarseSurface }[] {
  const segments: { start: number; end: number; kind: CoarseSurface }[] = [];
  runs.forEach(([start, kind], i) => segments.push({ start, end: runs[i + 1]?.[0] ?? totalM, kind: coarseOf(kind) }));

  const stable: typeof segments = [];
  for (const segment of segments) {
    const prev = stable[stable.length - 1];
    if (segment.end - segment.start < MIN_SURFACE_RUN_M && prev) {
      prev.end = segment.end;
    } else if (prev && prev.kind === segment.kind) {
      prev.end = segment.end;
    } else {
      stable.push({ ...segment });
    }
  }
  return stable.slice(1).map((s) => ({ distanceM: s.start, kind: s.kind }));
}

const ORDER: Record<Instruction['kind'], number> = { start: 0, turn: 1, surface: 1, via: 1, end: 2 };

export function buildInstructions(path: NavPath): Instruction[] {
  const at = (distanceM: number) => pointAt(path, distanceM);
  const list: Instruction[] = [{ id: 'start', kind: 'start', distanceM: 0, lngLat: at(0), text: 'Départ' }];

  for (const corner of path.fallbackRanges?.length === 0 ? [] : findCorners(path)) {
    if (path.fallbackRanges && !path.fallbackRanges.some(([start, end]) => corner.distanceM >= start && corner.distanceM < end)) continue;
    const turn = classifyTurn(corner.deltaDeg);
    if (!turn) continue;
    list.push({
      id: `turn-${Math.round(corner.distanceM)}`,
      kind: 'turn',
      distanceM: corner.distanceM,
      lngLat: at(corner.distanceM),
      turn,
      text: TURN_TEXT[turn],
    });
  }

  for (const [index, maneuver] of (path.maneuvers ?? []).entries()) {
    const turn = ROUTER_TURNS[maneuver.command];
    if (!turn || !Number.isFinite(maneuver.distanceM) || maneuver.distanceM < 0 || maneuver.distanceM > path.totalM) continue;
    list.push({
      id: `maneuver-${index}-${Math.round(maneuver.distanceM)}`,
      kind: 'turn',
      distanceM: maneuver.distanceM,
      lngLat: maneuver.lngLat,
      turn,
      text: maneuverText(turn, maneuver.exit),
    });
  }

  for (const change of surfaceChanges(path.surface, path.totalM)) {
    if (change.distanceM < EDGE_M || path.totalM - change.distanceM < EDGE_M) continue;
    list.push({
      id: `surface-${Math.round(change.distanceM)}`,
      kind: 'surface',
      distanceM: change.distanceM,
      lngLat: at(change.distanceM),
      surface: change.kind,
      text: SURFACE_TEXT[change.kind],
    });
  }

  path.stops.forEach((distanceM, i) =>
    list.push({ id: `via-${i + 1}`, kind: 'via', distanceM, lngLat: at(distanceM), text: path.stopNames?.[i] ?? `Étape ${i + 1}` }),
  );

  list.push({ id: 'end', kind: 'end', distanceM: path.totalM, lngLat: at(path.totalM), text: 'Arrivée' });
  return list.sort((a, b) => a.distanceM - b.distanceM || ORDER[a.kind] - ORDER[b.kind]);
}
