import { useEffect, useState } from 'react';
import { fetchSnapshot, LiveApiError } from '../liveApi';
import type { LiveSnapshot } from '../liveCore';

const POLL_MS = 5_000;
const POLL_HIDDEN_MS = 30_000;

export interface SnapshotState {
  snapshot: LiveSnapshot | null;
  // Heure locale de la dernière réponse : l'âge de la position se mesure avec l'horloge du serveur, puis ce délai.
  fetchedAt: number;
  // gone : le partage n'existe plus (ou a expiré) · offline : le service est injoignable, on réessaie.
  problem: 'gone' | 'offline' | null;
  loaded: boolean;
}

// Relit le partage toutes les 5 s (30 s onglet masqué) jusqu'à sa fin ; revient aussitôt quand l'onglet redevient visible.
export function useLiveSnapshot(id: string | null): SnapshotState {
  const [state, setState] = useState<SnapshotState>({ snapshot: null, fetchedAt: 0, problem: null, loaded: false });

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finished = false;

    const poll = async () => {
      clearTimeout(timer);
      try {
        const snapshot = await fetchSnapshot(id, controller.signal);
        setState({ snapshot, fetchedAt: Date.now(), problem: null, loaded: true });
        if (snapshot.ended) finished = true;
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof LiveApiError && error.status === 404) {
          setState((s) => ({ ...s, problem: 'gone', loaded: true }));
          finished = true;
        } else {
          setState((s) => ({ ...s, problem: 'offline', loaded: true }));
        }
      }
      if (!finished && !controller.signal.aborted) timer = setTimeout(() => void poll(), document.visibilityState === 'visible' ? POLL_MS : POLL_HIDDEN_MS);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible' && !finished) void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id]);

  return state;
}
