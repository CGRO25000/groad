import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { RoutingError } from '@/features/routing/brouter';
import { applyAutoPlan } from './autoApply';
import { AutoPlanError, computeAutoPlan, type AutoInput, type AutoPlanResult, type AutoProgress } from './autoRoute';

type Status = 'idle' | 'computing' | 'ready' | 'applying' | 'error';

interface AutoState {
  tripId: string | null;
  status: Status;
  progress: AutoProgress | null;
  result: AutoPlanResult | null;
  error: string | null;
  start: (input: AutoInput) => void;
  cancel: () => void;
  apply: () => Promise<boolean>;
  dismiss: () => void;
}

let controller: AbortController | null = null;

const messageOf = (error: unknown): string =>
  error instanceof AutoPlanError || error instanceof RoutingError ? error.message : "Le calcul de l'itinéraire a échoué. Réessayez dans un instant.";

// Un seul calcul à la fois : l'itinéraire du voyage ouvert, puis la proposition à valider.
export const useAutoStore = create<AutoState>()((set, get) => ({
  tripId: null,
  status: 'idle',
  progress: null,
  result: null,
  error: null,

  start: (input) => {
    controller?.abort();
    const mine = new AbortController();
    controller = mine;
    set({ tripId: input.trip.id, status: 'computing', progress: null, result: null, error: null });
    computeAutoPlan(input, mine.signal, (progress) => {
      if (controller === mine) set({ progress });
    })
      .then((result) => {
        if (controller === mine) set({ status: 'ready', result, progress: null });
      })
      .catch((error: unknown) => {
        if (controller !== mine) return;
        if (mine.signal.aborted) set({ status: 'idle', progress: null });
        else set({ status: 'error', error: messageOf(error), progress: null });
      });
  },

  cancel: () => {
    controller?.abort();
    controller = null;
    if (get().status === 'computing') set({ status: 'idle', progress: null });
  },

  apply: async () => {
    const { tripId, result } = get();
    if (!tripId || !result || get().status !== 'ready') return false;
    const mine = new AbortController();
    controller = mine;
    set({ status: 'applying' });
    try {
      const ok = await applyAutoPlan(tripId, result, mine.signal);
      if (controller !== mine) return false;
      if (ok) {
        set({ status: 'idle', result: null });
        useToastStore.getState().push({ kind: 'success', message: `${result.days.length} étape${result.days.length > 1 ? 's' : ''} créée${result.days.length > 1 ? 's' : ''} pour le voyage.` });
      } else {
        set({ status: 'ready' });
      }
      return ok;
    } catch {
      if (controller === mine) set({ status: 'ready' });
      return false;
    }
  },

  dismiss: () => {
    if (get().status === 'applying') return;
    controller?.abort();
    controller = null;
    set({ tripId: null, status: 'idle', progress: null, result: null, error: null });
  },
}));
