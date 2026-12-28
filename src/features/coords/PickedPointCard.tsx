import { MapPinPlus, Navigation, X } from 'lucide-react';
import { placeMark } from '@/features/marks/quickMark';
import { navigateToPoint } from '@/features/quicknav/quickNav';
import { useCoordsStore } from './coordsStore';
import { formatDecimal } from './projections';

const clear = () => useCoordsStore.getState().setTarget(null);

// Fiche du point choisi sur la carte : y aller (ouvre « Naviguer » avec ce point) ou y poser un repère.
export function PickedPointCard() {
  const target = useCoordsStore((s) => s.target);
  if (!target) return null;

  return (
    <section aria-label="Point choisi" className="pointer-events-auto w-full space-y-2 rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Point choisi</h2>
          <p className="truncate font-mono text-xs text-muted">{formatDecimal(target.lngLat)}</p>
        </div>
        <button type="button" aria-label="Fermer le point choisi" onClick={clear} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (navigateToPoint(target.lngLat)) clear();
          }}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Navigation className="size-4" aria-hidden="true" />
          Y aller
        </button>
        <button
          type="button"
          onClick={() => {
            placeMark(target.lngLat);
            clear();
          }}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <MapPinPlus className="size-4" aria-hidden="true" />
          Repère
        </button>
      </div>
    </section>
  );
}
