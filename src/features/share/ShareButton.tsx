import { Share2 } from 'lucide-react';
import { useGpsStore } from '@/features/gps/gpsStore';
import { sharePosition } from './sharePosition';

// Envoie la position actuelle à un proche (feuille de partage de l'appareil, ou copie du lien).
export function ShareButton({ large = false, menu = false, onAction }: { large?: boolean; menu?: boolean; onAction?: () => void }) {
  const hasFix = useGpsStore((s) => s.fix !== null);
  return (
    <button
      type="button"
      aria-label="Partager ma position"
      title="Partager ma position"
      disabled={!hasFix}
      onClick={() => {
        void sharePosition();
        onAction?.();
      }}
      className={menu
        ? 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40'
        : `grid shrink-0 place-items-center rounded-full text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${large ? 'size-11 bg-surface-2 text-fg' : 'size-11 hover:bg-surface-2'}`}
    >
      <Share2 className="size-4" aria-hidden="true" />
      {menu && <span>Partager ma position</span>}
    </button>
  );
}
