import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

export interface LiveSession {
  id: string;
  // Clé d'écriture : elle ne quitte jamais cet appareil, le lien partagé ne contient que l'identifiant.
  key: string;
  name: string;
  startedAt: number;
  withRoute: boolean;
  // Le partage s'arrête de lui-même quelques secondes après l'arrivée du parcours suivi.
  stopOnArrival?: boolean;
}

// idle : pas de partage · starting : création en cours · live : partage actif · error : actif mais le dernier envoi a échoué.
export type LiveStatus = 'idle' | 'starting' | 'live' | 'error';

interface LiveState {
  session: LiveSession | null;
  status: LiveStatus;
  error: string | null;
  lastSentAt: number | null;
  sent: number;
  // Partages arrêtés dont le serveur n'a pas pu être prévenu (hors connexion) : l'arrêt est renvoyé dès que possible.
  pendingEnd: { id: string; key: string }[];
  set: (patch: Partial<Omit<LiveState, 'set'>>) => void;
}

// Le partage actif est conservé : après un rechargement de la page, il reprend (la clé est restée sur l'appareil).
export const useLiveStore = create<LiveState>()(
  persist(
    (set) => ({
      session: null,
      status: 'idle',
      error: null,
      lastSentAt: null,
      sent: 0,
      pendingEnd: [],
      set: (patch) => set(patch),
    }),
    { name: storageKey('live'), version: 1, partialize: (s) => ({ session: s.session, pendingEnd: s.pendingEnd }) },
  ),
);
