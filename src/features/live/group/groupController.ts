import { batterySaverActive } from '@/features/power/power';
import { fetchGroup, LiveApiError } from '../liveApi';
import { useGroupStore } from './groupStore';

const POLL_MS = 10_000;
const POLL_HIDDEN_MS = 60_000;

let busy = false;

async function refresh(): Promise<void> {
  const { members } = useGroupStore.getState();
  if (members.length === 0 || busy) return;
  busy = true;
  try {
    const snapshots = await fetchGroup(members.map((m) => m.id));
    useGroupStore.getState().setResult(snapshots, Date.now());
  } catch (error) {
    useGroupStore.getState().setError(error instanceof LiveApiError ? error.message : 'La lecture du groupe a échoué.');
  } finally {
    busy = false;
  }
}

// Relit la position des membres suivis toutes les 10 s (60 s en arrière-plan), tant qu'il y en a ; à appeler une fois au démarrage.
export function bootGroup(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const loop = async () => {
    await refresh();
    if (!stopped) timer = setTimeout(() => void loop(), document.visibilityState !== 'visible' ? POLL_HIDDEN_MS : batterySaverActive() ? POLL_MS * 3 : POLL_MS);
  };
  const restart = () => {
    clearTimeout(timer);
    void loop();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') restart();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', restart);
  // Un membre ajouté ou retiré se voit aussitôt.
  const unsubscribe = useGroupStore.subscribe((state, previous) => {
    if (state.members.length !== previous.members.length) restart();
  });
  void loop();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', restart);
  };
}
