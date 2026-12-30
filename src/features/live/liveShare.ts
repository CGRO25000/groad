import { etaSeconds } from '@/features/navigation/guidance';
import { useNavStore } from '@/features/navigation/navStore';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

// Heure d'arrivée estimée (ms) du parcours suivi, ou null sans navigation en cours.
export function navArrivalMs(now = Date.now()): number | null {
  const nav = useNavStore.getState();
  if (nav.status !== 'running' || !nav.path) return null;
  const remainingM = nav.progress ? Math.max(0, nav.path.totalM - nav.progress.distanceM) : nav.path.totalM;
  return now + etaSeconds(remainingM, nav.speedMs, nav.activity) * 1000;
}

// Texte qui accompagne le lien de suivi.
export function liveShareText(name: string, withRoute: boolean, arrivalMs: number | null): string {
  const lead = name ? `${name} : ` : '';
  if (!withRoute) return `${lead}suivez ma position en direct`;
  return `${lead}suivez mon trajet en direct${arrivalMs === null ? '' : `, arrivée prévue vers ${clock(arrivalMs)}`}`;
}

// Message d'arrivée à envoyer aux proches (par la messagerie de leur choix : rien ne part sans geste de l'utilisateur).
export function arrivalMessage(name: string, at: number): string {
  return `Bien arrivé à ${clock(at)}${name ? ` (${name})` : ''}.`;
}
