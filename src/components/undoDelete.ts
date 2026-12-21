import { useToastStore } from './toastStore';

export const UNDO_MS = 8000;

// Suppressions dont l'annulation est encore possible : on les termine si la page se ferme.
const waiting = new Set<() => void>();
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => [...waiting].forEach((finish) => finish()));

interface UndoableDelete {
  label: string;
  // Supprime l'élément lui-même.
  remove: () => Promise<boolean>;
  // Le remet tel qu'il était.
  restore: () => Promise<boolean>;
  // Ce qui dépend de l'élément (photos, cartes) : supprimé seulement quand l'annulation n'est plus possible.
  finalize?: () => void;
}

let counter = 0;

export async function deleteWithUndo({ label, remove, restore, finalize }: UndoableDelete): Promise<void> {
  if (!(await remove())) return;
  let open = true;
  const finish = () => {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    waiting.delete(finish);
    finalize?.();
  };
  const timer = setTimeout(finish, UNDO_MS + 500);
  waiting.add(finish);
  useToastStore.getState().push({
    id: `undo-${++counter}`,
    kind: 'info',
    message: `« ${label} » supprimé.`,
    durationMs: UNDO_MS,
    action: {
      label: 'Annuler',
      run: () => {
        if (!open) return;
        open = false;
        clearTimeout(timer);
        waiting.delete(finish);
        void restore();
      },
    },
  });
}
