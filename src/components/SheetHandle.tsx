import { useRef } from 'react';

interface Props {
  collapsed: boolean;
  onToggle: () => void;
  // Ce que la feuille cache une fois réduite, pour le libellé d'accessibilité.
  what?: string;
  showOnWide?: boolean;
  // Glisser la poignée : renvoie true si la feuille a géré le geste elle-même (changement de hauteur).
  onDrag?: (direction: 'up' | 'down') => boolean;
}

const DRAG_PX = 28;

// Poignée en haut d'une feuille du bas (mobile) : toucher ou glisser vers le bas la réduit pour voir la carte, vers le haut la rouvre.
export function SheetHandle({ collapsed, onToggle, what = 'le panneau', onDrag, showOnWide = false }: Props) {
  const startY = useRef<number | null>(null);
  const dragged = useRef(false);

  return (
    <button
      type="button"
      aria-label={collapsed ? `Agrandir ${what}` : `Réduire ${what} pour voir la carte`}
      aria-expanded={!collapsed}
      onPointerDown={(e) => {
        startY.current = e.clientY;
        dragged.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => {
        const dy = startY.current === null ? 0 : e.clientY - startY.current;
        startY.current = null;
        if (Math.abs(dy) > DRAG_PX) {
          dragged.current = true;
          if (onDrag?.(dy < 0 ? 'up' : 'down')) return;
          if ((dy > 0 && !collapsed) || (dy < 0 && collapsed)) onToggle();
        }
      }}
      onClick={() => {
        if (dragged.current) dragged.current = false;
        else onToggle();
      }}
      className={`grid h-11 w-full shrink-0 touch-none place-items-center rounded-t-3xl focus-visible:outline-2 focus-visible:outline-accent ${showOnWide ? '' : 'md:hidden'}`}
    >
      <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-line" />
    </button>
  );
}
