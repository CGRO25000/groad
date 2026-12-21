import { useEffect } from 'react';
import { useToastStore } from '@/components/toastStore';
import type { ParsedGeoFile } from '@/features/exchange/geoFiles';
import { useImportStore } from '@/features/exchange/importStore';
import { decodeShared, payloadOfHash, ShareError } from './shareLink';

// Un lien de partage ouvert dans l'application passe par le même écran de confirmation qu'un fichier GPX.
export function openShareLink(hash: string): boolean {
  // Voyage entier (#t1=…) : traité à la demande, avec son propre écran de confirmation.
  if (hash.startsWith('#t1=')) {
    void import('@/features/trips/tripImport').then((m) => m.openTripLink(hash));
    return true;
  }
  const payload = payloadOfHash(hash);
  if (!payload) return false;
  // Le fragment est retiré de la barre d'adresse : le tracé n'y reste pas et ne se réimporte pas au rechargement.
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  try {
    const shared = decodeShared(payload);
    const parsed: ParsedGeoFile = {
      format: 'link',
      tracks: [],
      lines: [{ name: shared.name, coords: shared.coords, ele: shared.coords.map(() => null), kind: shared.activity }],
      waypoints: [],
    };
    useImportStore.getState().open({ fileName: 'Parcours reçu par lien', parsed });
  } catch (error) {
    useToastStore.getState().push({ kind: 'error', message: error instanceof ShareError ? error.message : 'Lien de partage illisible.' });
  }
  return true;
}

export function useShareLinkIntake(): void {
  useEffect(() => {
    openShareLink(location.hash);
    const onHash = () => openShareLink(location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
}
