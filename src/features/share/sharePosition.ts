import { useToastStore } from '@/components/toastStore';
import { activeProfile } from '@/features/account/accounts';
import { publicLink } from '@/features/cloud/config';
import { useGpsStore } from '@/features/gps/gpsStore';
import { positionUrl } from './positionLink';

const push = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

// Message avec la position actuelle : le lien ouvre une carte Groad dans le navigateur du destinataire ; les coordonnées et un lien de carte servent de secours.
export function positionMessage(lat: number, lng: number, accuracyM: number, at: Date, link: string): string {
  const time = at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return [
    `Ma position à ${time} (précision ±${Math.round(accuracyM)} m) :`,
    link,
    `Coordonnées : ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    `Si le lien ne s'ouvre pas : https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`,
  ].join('\n');
}

function senderName(): string {
  try {
    return activeProfile(localStorage)?.name ?? '';
  } catch {
    return '';
  }
}

// Partage ponctuel, à l'initiative de l'utilisateur : rien n'est envoyé par l'application elle-même.
export async function sharePosition(): Promise<void> {
  const fix = useGpsStore.getState().fix;
  if (!fix) {
    push('info', "Position GPS indisponible : activez la localisation et attendez le signal.");
    return;
  }
  const { origin, base } = publicLink();
  const link = positionUrl(origin, base, { lat: fix.lat, lng: fix.lng, accuracyM: fix.accuracy, at: fix.timestamp, name: senderName() });
  const text = positionMessage(fix.lat, fix.lng, fix.accuracy, new Date(fix.timestamp), link);

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Ma position', text });
    } catch (error) {
      // Fermer la feuille de partage n'est pas une erreur.
      if ((error as { name?: string }).name !== 'AbortError') push('error', 'Le partage a échoué.');
    }
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    push('success', 'Position copiée : collez-la dans votre messagerie.');
  } catch {
    push('error', "Impossible de copier la position sur cet appareil.");
  }
}
