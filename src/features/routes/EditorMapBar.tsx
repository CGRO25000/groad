import { Crosshair, Plus, Move, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSheetHeightValue } from '@/app/useSheetHeight';
import { useMapStore } from '@/features/map/mapStore';
import { pointKey } from '@/features/routing/path';
import type { LngLat } from '@/lib/geo';
import { useEditorStore } from './editorStore';
import { stepIndexes } from './steps';

const WIDE_QUERY = '(min-width: 768px)';
// Largeur du panneau latéral de l'éditeur sur grand écran (24 rem) et ses marges.
const PANEL_REM = 25;

const BUTTON =
  'pointer-events-auto flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold shadow-lg ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40';

// Centre de la zone de carte restée visible : au-dessus de la feuille du bas sur téléphone, à droite du panneau sur grand écran.
function useAimPoint(): { x: number; y: number } {
  const sheetH = useSheetHeightValue();
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight, wide: window.matchMedia(WIDE_QUERY).matches }));
  useEffect(() => {
    const update = () => setView({ w: window.innerWidth, h: window.innerHeight, wide: window.matchMedia(WIDE_QUERY).matches });
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const left = view.wide ? PANEL_REM * parseFloat(getComputedStyle(document.documentElement).fontSize) : 0;
  return { x: left + (view.w - left) / 2, y: (view.h - (view.wide ? 0 : sheetH)) / 2 };
}

function Reticle() {
  const line = { strokeLinecap: 'round' } as const;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" className="drop-shadow-md">
      {[4, 2].map((width) => (
        <g key={width} stroke={width === 4 ? '#ffffff' : 'var(--c-accent)'} strokeWidth={width} {...line}>
          <circle cx="32" cy="32" r="12" />
          <path d="M32 6v14M32 44v14M6 32h14M44 32h14" />
        </g>
      ))}
      <circle cx="32" cy="32" r="2" fill="var(--c-accent)" />
    </svg>
  );
}

// Viseur au centre de la carte et actions sur le point sélectionné : poser ou déplacer un point avec précision, sans que le doigt le cache.
export default function EditorMapBar() {
  const aiming = useEditorStore((s) => s.aiming);
  const selected = useEditorStore((s) => s.selected);
  const points = useEditorStore((s) => s.points);
  const closed = useEditorStore((s) => s.closed);
  const labels = useEditorStore((s) => s.labels);
  const map = useMapStore((s) => s.map);
  const aim = useAimPoint();
  const store = useEditorStore.getState;

  const hasSelection = selected !== null && selected < points.length;
  const steps = stepIndexes(points.length, closed);
  const role = (index: number): string =>
    index === 0 ? 'Départ' : index === points.length - 1 && !closed ? 'Arrivée' : `Étape ${steps.indexOf(index) + 1}`;

  const aimed = (): LngLat | null => {
    if (!map) return null;
    const at = map.unproject([aim.x, aim.y]);
    return [at.lng, at.lat];
  };
  const addHere = () => {
    const at = aimed();
    if (!at) return;
    navigator.vibrate?.(15);
    store().addPoint(at);
  };
  const moveHere = () => {
    const at = aimed();
    if (!at || !hasSelection) return;
    navigator.vibrate?.(15);
    store().relocatePoint(selected, at);
  };

  return (
    <>
      {aiming && (
        <div aria-hidden="true" className="pointer-events-none fixed z-20 -translate-x-1/2 -translate-y-1/2" style={{ left: aim.x, top: aim.y }}>
          <Reticle />
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Édition du tracé sur la carte"
        className="kb-hide pointer-events-none fixed left-3 z-20 flex flex-wrap items-center gap-2 right-[calc(var(--safe-right)+var(--btn)+1.5rem)] md:left-[26rem]"
        style={{ bottom: 'calc(var(--sheet-h, 0px) + var(--safe-bottom) + 2.5rem)' }}
      >
        {hasSelection && (
          <span className="pointer-events-auto max-w-full truncate rounded-full bg-surface px-3 py-2 text-sm font-medium shadow-lg ring-1 ring-line">
            {role(selected)} · {labels[pointKey(points[selected])] ?? 'point de la carte'}
          </span>
        )}
        {aiming && (
          <button type="button" onClick={addHere} className={`${BUTTON} bg-accent text-accent-fg`}>
            <Plus className="size-5" aria-hidden="true" />
            Ajouter ici
          </button>
        )}
        {aiming && hasSelection && (
          <button type="button" onClick={moveHere} className={`${BUTTON} bg-surface text-fg`}>
            <Move className="size-5" aria-hidden="true" />
            Déplacer ici
          </button>
        )}
        {hasSelection && (
          <button type="button" aria-label={`Supprimer le point : ${role(selected)}`} onClick={() => store().removePoint(selected)} className={`${BUTTON} bg-surface text-danger`}>
            <Trash2 className="size-5" aria-hidden="true" />
            Supprimer
          </button>
        )}
        <button
          type="button"
          aria-pressed={aiming}
          onClick={() => store().setAiming(!aiming)}
          className={`${BUTTON} bg-surface text-fg`}
        >
          {aiming ? <X className="size-5" aria-hidden="true" /> : <Crosshair className="size-5" aria-hidden="true" />}
          {aiming ? 'Fermer le viseur' : 'Viseur'}
        </button>
      </div>
    </>
  );
}
