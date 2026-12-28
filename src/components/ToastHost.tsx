import { X } from 'lucide-react';
import { useToastStore } from './toastStore';

const KIND_STYLES = {
  info: 'ring-line',
  success: 'ring-accent',
  error: 'ring-danger',
} as const;

// Au-delà, les messages plus anciens attendent : une pile de notifications couvrirait la carte sur téléphone.
const MAX_VISIBLE = 2;

export function ToastHost() {
  const all = useToastStore((s) => s.toasts);
  const toasts = all.slice(-MAX_VISIBLE);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      role="status"
      aria-live="polite"
      className="bottom-toast pointer-events-none fixed inset-x-0 z-40 flex flex-col items-center gap-2 pr-[calc(var(--btn)+1.5rem)] pl-3"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`animate-sheet pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-surface py-1.5 pr-1.5 pl-4 text-sm text-fg shadow-xl ring-1 ${KIND_STYLES[t.kind]}`}
        >
          <span className="min-w-0 flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action?.run();
                dismiss(t.id);
              }}
              className="min-h-11 shrink-0 rounded-full bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Fermer la notification"
            onClick={() => dismiss(t.id)}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
