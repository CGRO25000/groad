import { useToastStore } from '@/components/toastStore';
import { publicHost } from '@/features/cloud/config';
import { appUrl, isLocalHost } from './ShareLinkSection';
import { fitShared, LINK_MAX_CHARS, shareUrl, type SharedRoute } from './shareLink';

const push = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

// Lien qui ouvre le parcours dans Groad chez le destinataire : le tracé simplifié est dans le fragment, aucun serveur ne le reçoit.
export const routeShareUrl = (base: string, route: SharedRoute): string => shareUrl(base, fitShared(route, LINK_MAX_CHARS).payload);

export const routeShareText = (name: string): string => `${name} — parcours Groad`;

// Partage rapide d'un parcours : la feuille de partage de l'appareil (WhatsApp, SMS, groupe…), ou la copie du lien.
export async function shareRoute(route: SharedRoute): Promise<void> {
  if (route.coords.length < 2) {
    push('info', 'Ce parcours est trop court pour être partagé.');
    return;
  }
  const url = routeShareUrl(appUrl(), route);
  const text = routeShareText(route.name);
  if (isLocalHost(publicHost())) push('info', "Cette application tourne à une adresse locale : un autre appareil ne pourra pas ouvrir le lien.");

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: route.name, text, url });
      return;
    } catch (error) {
      // Fermer la feuille de partage n'est pas une erreur.
      if ((error as { name?: string }).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    push('success', 'Lien du parcours copié : collez-le dans votre messagerie.');
  } catch {
    push('error', 'Impossible de partager le parcours sur cet appareil.');
  }
}
