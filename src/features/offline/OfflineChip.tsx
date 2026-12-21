import { CloudCheck, CloudOff } from 'lucide-react';
import { useOfflineStore } from './offlineStore';

// État de la carte téléchargée d'un parcours ou d'une trace : dit avant le départ si la navigation marchera sans réseau.
export function OfflineChip({ ownerId }: { ownerId: string }) {
  const area = useOfflineStore((s) => s.areas[ownerId]);
  const loaded = useOfflineStore((s) => s.loaded);
  if (!loaded) return null;

  if (!area) {
    return (
      <span className="mt-1.5 flex w-fit items-center gap-1 text-xs text-muted">
        <CloudOff className="size-3.5" aria-hidden="true" />
        Carte non téléchargée
      </span>
    );
  }
  const incomplete = area.missing > 0;
  return (
    <span
      className={`mt-1.5 flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        incomplete ? 'bg-[#fde68a] text-[#111827]' : 'bg-accent/15 text-fg'
      }`}
    >
      <CloudCheck className="size-3.5" aria-hidden="true" />
      {incomplete ? `Carte hors ligne incomplète (${area.missing} tuiles manquantes)` : 'Carte hors ligne prête'}
    </span>
  );
}
