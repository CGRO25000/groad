import { Share2 } from 'lucide-react';
import { useGpsStore } from '@/features/gps/gpsStore';
import { sharePosition } from './sharePosition';

// Envoie la position actuelle à un proche (feuille de partage de l'appareil, ou copie du lien).
export function ShareButton({ large = false }: { large?: boolean }) {
  const hasFix = useGpsStore((s) => s.fix !== null);
  return (
    <button
      type="button"
      aria-label="Partager ma position"
      title="Partager ma position"
      disabled={!hasFix}
      onClick={() => void sharePosition()}
      className={`grid shrink-0 place-items-center rounded-full text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${
        large ? 'size-11 bg-surface-2 text-fg' : 'size-11 hover:bg-surface-2'
      }`}
    >
      <Share2 className="size-4" aria-hidden="true" />
    </button>
  );
}
