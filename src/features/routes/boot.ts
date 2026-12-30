import { useToastStore } from '@/components/toastStore';
import { useEditorStore } from './editorStore';
import { useRoutesStore } from './routesStore';
import type { EditorDraft } from './types';

const DRAFT_KEY = 'editor';
const SAVE_DELAY_MS = 600;
const loadDb = () => import('@/db/db');

function currentDraft(): EditorDraft | null {
  const s = useEditorStore.getState();
  if (!s.active || (s.points.length === 0 && !s.pendingEnd)) return null;
  return {
    key: DRAFT_KEY,
    updatedAt: Date.now(),
    routeId: s.routeId,
    createdAt: s.createdAt,
    name: s.name,
    activity: s.activity,
    points: s.points,
    closed: s.closed,
    terrain: s.terrain,
    difficulty: s.difficulty,
    avoid: s.avoid,
    labels: s.labels,
    pendingEnd: s.pendingEnd,
    pois: s.pois,
  };
}

async function persistDraft(): Promise<void> {
  const draft = currentDraft();
  try {
    const { db } = await loadDb();
    if (draft) await db.drafts.put(draft);
    else await db.drafts.delete(DRAFT_KEY);
  } catch {
    // Le brouillon est une sécurité : un échec ne doit pas gêner l'édition.
  }
}

// Brouillon du parcours en cours : sauvegardé en continu pour survivre à une fermeture inattendue.
let started: Promise<void> | undefined;

export function bootRoutes(): Promise<void> {
  return (started ??= run());
}

async function run(): Promise<void> {
  await useRoutesStore.getState().load();

  try {
    const { db } = await loadDb();
    const draft = await db.drafts.get(DRAFT_KEY);
    if (draft && (draft.points.length > 0 || draft.pendingEnd) && !useEditorStore.getState().active) {
      useEditorStore.getState().restore(draft);
      useToastStore.getState().push({ kind: 'info', message: 'Parcours en cours restauré après une fermeture inattendue.' });
    }
  } catch {
    // Pas de brouillon exploitable.
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  useEditorStore.subscribe((state, previous) => {
    const unchanged =
      state.points === previous.points &&
      state.name === previous.name &&
      state.activity === previous.activity &&
      state.closed === previous.closed &&
      state.terrain === previous.terrain &&
      state.difficulty === previous.difficulty &&
      state.avoid === previous.avoid &&
      state.labels === previous.labels &&
      state.pendingEnd === previous.pendingEnd &&
      state.pois === previous.pois &&
      state.active === previous.active;
    if (unchanged) return;
    clearTimeout(timer);
    timer = setTimeout(() => void persistDraft(), state.active ? SAVE_DELAY_MS : 0);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      clearTimeout(timer);
      void persistDraft();
    }
  });
}
