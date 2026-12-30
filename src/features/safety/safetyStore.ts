import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { Sensitivity } from './crash';
import type { AlertReason } from './alertMessage';

// countdown : « tout va bien ? » avec compte à rebours · alarm : sans réponse, l'alerte est prête à partir.
export type AlertPhase = 'countdown' | 'alarm';

export interface ActiveAlert {
  reason: AlertReason;
  phase: AlertPhase;
  startedAt: number;
  // Fin du compte à rebours (ms) : passé ce délai sans réponse, l'alarme sonne.
  deadline: number;
  // Essai : le suivi en direct ne démarre pas tout seul.
  test: boolean;
}

interface SafetyState {
  crashEnabled: boolean;
  sensitivity: Sensitivity;
  ownerName: string;
  contactName: string;
  contactPhone: string;
  // Au déclenchement de l'alarme, démarre le suivi en direct pour que le contact voie la position.
  autoLive: boolean;
  // Heure de retour annoncée (ms) ; null sans minuterie.
  returnBy: number | null;
  alert: ActiveAlert | null;
  set: (patch: Partial<Omit<SafetyState, 'set'>>) => void;
}

export const useSafetyStore = create<SafetyState>()(
  persist(
    (set) => ({
      crashEnabled: false,
      sensitivity: 'standard',
      ownerName: '',
      contactName: '',
      contactPhone: '',
      autoLive: true,
      returnBy: null,
      alert: null,
      set: (patch) => set(patch),
    }),
    {
      name: storageKey('safety'),
      version: 1,
      partialize: (s) => ({
        crashEnabled: s.crashEnabled,
        sensitivity: s.sensitivity,
        ownerName: s.ownerName,
        contactName: s.contactName,
        contactPhone: s.contactPhone,
        autoLive: s.autoLive,
        returnBy: s.returnBy,
      }),
    },
  ),
);
