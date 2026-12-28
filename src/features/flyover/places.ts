import { snapToPath } from '@/features/navigation/path';
import type { LngLat } from '@/lib/geo';
import type { FlyPath } from './flyoverMath';

// Classes de la couche « place » des tuiles vectorielles que le survol signale.
export type PlaceClass = 'city' | 'town' | 'village' | 'hamlet' | 'suburb';

export const PLACE_LABEL: Record<PlaceClass, string> = {
  city: 'Ville',
  town: 'Petite ville',
  village: 'Village',
  hamlet: 'Hameau',
  suburb: 'Quartier',
};

// Importance d'un lieu : 0 passe devant les autres quand deux sont voisins.
export const PLACE_RANK: Record<PlaceClass, number> = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4 };

// Écart maximal entre le tracé et le centre d'un lieu pour le signaler : une ville s'étend bien plus qu'un hameau.
export const PLACE_REACH_M: Record<PlaceClass, number> = { city: 3500, town: 2500, village: 1500, hamlet: 800, suburb: 900 };

// Distance du centre à partir de laquelle on dit traverser le lieu.
export const PLACE_INSIDE_M: Record<PlaceClass, number> = { city: 700, town: 500, village: 350, hamlet: 200, suburb: 250 };

// Deux lieux plus proches que cela le long du tracé : on ne garde que le plus important.
const MIN_GAP_M = 600;

export interface FoundPlace {
  name: string;
  cls: PlaceClass;
  lngLat: LngLat;
}

export interface PlaceStop extends FoundPlace {
  // Distance depuis le départ, le long du tracé, du point le plus proche du centre du lieu.
  alongM: number;
  offM: number;
}

export function placeClassOf(value: unknown): PlaceClass | null {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLACE_RANK, value) ? (value as PlaceClass) : null;
}

// Distance (m) d'un point à une ligne, sur de courtes distances (projection locale).
function distanceToLineM(line: LngLat[], point: LngLat): number {
  const ky = 111_195;
  const kx = ky * Math.cos((point[1] * Math.PI) / 180);
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = (line[i][0] - point[0]) * kx;
    const ay = (line[i][1] - point[1]) * ky;
    const dx = (line[i + 1][0] - point[0]) * kx - ax;
    const dy = (line[i + 1][1] - point[1]) * ky - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

// Lieux traversés ou longés, dans l'ordre du trajet : un par nom (le plus proche du tracé), et pas deux à moins de MIN_GAP_M.
export function placeStops(path: FlyPath, found: FoundPlace[]): PlaceStop[] {
  if (path.coords.length < 2 || found.length === 0) return [];
  const route = { coords: path.coords, cum: path.cum, totalM: path.totalM, surface: [], stops: [] };

  // Les lieux loin de tout le tracé allégé n'ont pas besoin du calcul précis.
  const lightLine = path.trail.coords;
  const near = found.filter((place) => distanceToLineM(lightLine, place.lngLat) <= PLACE_REACH_M[place.cls] + 100);

  const byName = new Map<string, PlaceStop>();
  for (const place of near) {
    const snap = snapToPath(route, place.lngLat, null);
    if (snap.offRouteM > PLACE_REACH_M[place.cls]) continue;
    const key = `${place.cls === 'suburb' ? 'suburb:' : ''}${place.name.toLowerCase()}`;
    const stop: PlaceStop = { ...place, alongM: snap.distanceM, offM: snap.offRouteM };
    const known = byName.get(key);
    if (!known || stop.offM < known.offM) byName.set(key, stop);
  }

  const sorted = [...byName.values()].sort((a, b) => a.alongM - b.alongM);
  const kept: PlaceStop[] = [];
  for (const stop of sorted) {
    const last = kept[kept.length - 1];
    if (last && stop.alongM - last.alongM < MIN_GAP_M) {
      const better = PLACE_RANK[stop.cls] < PLACE_RANK[last.cls] || (PLACE_RANK[stop.cls] === PLACE_RANK[last.cls] && stop.offM < last.offM);
      if (better) kept[kept.length - 1] = stop;
    } else {
      kept.push(stop);
    }
  }
  return kept;
}
