import { Send } from 'lucide-react';
import { useToastStore } from '@/components/toastStore';
import { arrivalMessage } from './liveShare';
import { useLiveStore } from './liveStore';

// À l'arrivée : prévenir un proche par la messagerie de son choix (la page de suivi ne peut avertir que si elle est ouverte).
export function ArrivalNotify({ name }: { name: string }) {
  const sharing = useLiveStore((s) => s.session?.stopOnArrival === true);
  const toast = useToastStore.getState().push;

  const send = async () => {
    const text = arrivalMessage(name, Date.now());
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Bien arrivé', text });
        return;
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ kind: 'success', message: 'Message copié : collez-le dans votre messagerie.' });
    } catch {
      toast({ kind: 'error', message: 'Impossible de copier le message sur cet appareil.' });
    }
  };

  return (
    <div className="space-y-2">
      {sharing && <p className="text-xs text-muted">Les proches qui suivent votre trajet voient que vous êtes arrivé ; le partage en direct s’arrête dans un instant.</p>}
      <button
        type="button"
        onClick={() => void send()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Send className="size-4" aria-hidden="true" />
        Prévenir un proche de mon arrivée
      </button>
    </div>
  );
}
