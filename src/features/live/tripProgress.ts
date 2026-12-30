import { cumulative, snapToPath } from '@/features/navigation/path';
import type { NavPath } from '@/features/navigation/types';
import type { LngLat } from '@/lib/geo';
import type { LivePosition } from './liveCore';

// En dessous, le véhicule est à l'arrêt : cette vitesse ne sert pas à estimer l'heure d'arrivée.
const MOVING_MS = 1;
// Distance à la fin du tracé en deçà de laquelle le trajet est considéré comme terminé (la position est envoyée toutes les 10 s, à quelques mètres près).
export const ARRIVED_M = 120;
// Au-delà, la personne n'est plus sur le parcours prévu : l'avancement n'est qu'indicatif.
export const OFF_ROUTE_M = 250;

export interface TripProgress {
  // Parcouru, restant et longueur du tracé, en mètres.
  doneM: number;
  remainingM: number;
  totalM: number;
  offRouteM: number;
}

export const routePathOf = (coords: LngLat[]): NavPath => {
  const cum = cumulative(coords);
  return { coords, cum, totalM: cum[cum.length - 1] ?? 0, surface: [], stops: [] };
};

// Vitesse moyenne lissée : les arrêts (feu, pause photo) ne la font pas tomber à zéro.
export function smoothSpeed(previous: number | null, sample: number | null): number | null {
  if (sample === null || !(sample >= MOVING_MS)) return previous;
  return previous === null ? sample : previous * 0.8 + sample * 0.2;
}

// Secondes restantes, ou null tant qu'aucune vitesse de déplacement n'est connue.
export function etaSeconds(remainingM: number, speedMs: number | null): number | null {
  return speedMs !== null && speedMs >= MOVING_MS ? remainingM / speedMs : null;
}

// Suit l'avancement d'une personne sur un tracé d'après les positions reçues (une page de suivi les lit toutes les 5 s).
export class TripTracker {
  private path: NavPath | null = null;
  private routeKey = '';
  private hintM: number | null = null;
  private maxM = 0;
  private lastAt: number | null = null;
  private speed: number | null = null;
  private reached = false;
  private current: TripProgress | null = null;

  // Prend en compte le dernier état connu ; sans effet si la position n'a pas changé.
  update(route: LngLat[] | null, position: LivePosition | null): void {
    if (route && route.length >= 2) {
      const key = `${route.length}|${route[0]}|${route[route.length - 1]}`;
      if (key !== this.routeKey) {
        this.routeKey = key;
        this.path = routePathOf(route);
        this.hintM = null;
        this.maxM = 0;
      }
    }
    if (!position || position.at === this.lastAt) return;
    this.lastAt = position.at;
    this.speed = smoothSpeed(this.speed, position.speed);
    if (!this.path || this.path.totalM <= 0) return;

    const snapped = snapToPath(this.path, [position.lng, position.lat], this.hintM);
    const progress: TripProgress = { doneM: snapped.distanceM, remainingM: Math.max(0, this.path.totalM - snapped.distanceM), totalM: this.path.totalM, offRouteM: snapped.offRouteM };
    this.current = progress;
    if (progress.offRouteM > OFF_ROUTE_M) return;
    this.hintM = snapped.distanceM;
    this.maxM = Math.max(this.maxM, snapped.distanceM);
    // Un parcours en boucle commence là où il finit : il faut avoir fait l'essentiel du chemin avant de parler d'arrivée.
    if (progress.remainingM <= ARRIVED_M && (progress.totalM < 300 || this.maxM >= progress.totalM * 0.6)) this.reached = true;
  }

  get progress(): TripProgress | null {
    return this.current;
  }

  // Vrai dès que la fin du tracé a été atteinte, et le reste : le partage s'arrête ensuite sans que ce soit une perte de signal.
  get arrived(): boolean {
    return this.reached;
  }

  etaS(): number | null {
    return this.current === null || this.reached ? null : etaSeconds(this.current.remainingM, this.speed);
  }
}
