import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';

const push = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

// Message avec la position actuelle et des liens de carte que le destinataire ouvre où il veut.
export function positionMessage(lat: number, lng: number, accuracyM: number, at: Date): string {
  const lat5 = lat.toFixed(5);
  const lng5 = lng.toFixed(5);
  const time = at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return [
    `Ma position à ${time} (précision ±${Math.round(accuracyM)} m) :`,
    `https://www.openstreetmap.org/?mlat=${lat5}&mlon=${lng5}#map=17/${lat5}/${lng5}`,
    `https://maps.google.com/?q=${lat5},${lng5}`,
  ].join('\n');
}

// Partage ponctuel, à l'initiative de l'utilisateur : rien n'est envoyé par l'application elle-même.
export async function sharePosition(): Promise<void> {
  const fix = useGpsStore.getState().fix;
  if (!fix) {
    push('info', "Position GPS indisponible : activez la localisation et attendez le signal.");
    return;
  }
  const text = positionMessage(fix.lat, fix.lng, fix.accuracy, new Date(fix.timestamp));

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
