import { useTracksStore } from '@/features/recording/tracksStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { identityOf, pickIdentity, type Identity } from './identity';

// Identité d'un nouveau parcours ou d'une nouvelle trace : la combinaison la moins utilisée.
export function newIdentity(): Identity {
  const used = [...useRoutesStore.getState().routes, ...useTracksStore.getState().tracks].map(identityOf);
  return pickIdentity(used);
}
