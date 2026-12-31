import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { RoutingError } from '@/features/routing/brouter';
import { applyAutoPlan } from './autoApply';
import { AutoPlanError, computeAutoPlan, type AutoInput, type AutoPlanResult, type AutoProgress } from './autoRoute';

type Status = 'idle' | 'computing' | 'ready' | 'applying' | 'error';

interface AutoState {
  tripId: string | null;
  status: Status;
  mode: 'plan' | 'route';
  progress: AutoProgress | null;
  result: AutoPlanResult | null;
  error: string | null;
  // `apply` : les étapes sont créées dès que le calcul est prêt, sans proposition à valider.
  start: (input: AutoInput, options?: { apply?: boolean }) => void;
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
  mode: 'plan',
  progress: null,
  result: null,
  error: null,

  start: (input, options = {}) => {
    controller?.abort();
    const mine = new AbortController();
    controller = mine;
    set({ tripId: input.trip.id, status: 'computing', mode: input.mode ?? 'plan', progress: null, result: null, error: null });
    computeAutoPlan(input, mine.signal, (progress) => {
      if (controller === mine) set({ progress });
    })
      .then(async (result) => {
        if (controller !== mine) return;
        set({ status: 'ready', result, progress: null });
        if (!options.apply) return;
        const ok = await get().apply();
        if (!ok && controller === mine && get().status === 'ready') set({ status: 'error', error: "Les étapes n'ont pas pu être enregistrées." });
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
        const days = result.days.length;
        useToastStore.getState().push({ kind: 'success', message: get().mode === 'route' ? 'Trajet mis à jour.' : `${days} étape${days > 1 ? 's' : ''} calculée${days > 1 ? 's' : ''} pour le voyage.` });
        if (result.repeats.length > 0) useToastStore.getState().push({ kind: 'info', message: result.repeats.join(' ') });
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
