import { useEffect, type RefObject } from 'react';

// Feuilles du bas actuellement affichées : plusieurs peuvent coexister (panneau ouvert au-dessus de l'éditeur), la plus haute compte.
const sheets = new Map<HTMLElement, boolean>();

function publish(wide: boolean) {
  const root = document.documentElement;
  if (sheets.size === 0) {
    root.style.removeProperty('--sheet-h');
    return;
  }
  let max = 0;
  for (const [el, bottomOnWide] of sheets) if (!wide || bottomOnWide) max = Math.max(max, el.offsetHeight);
  root.style.setProperty('--sheet-h', `${max}px`);
}

// Publie la hauteur des feuilles du bas dans --sheet-h pour que boutons, échelle et crédits se placent au-dessus.
// Sur grand écran la feuille devient un panneau latéral : rien à réserver en bas.
export function useSheetHeight(ref: RefObject<HTMLElement | null>, bottomOnWide = false) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wide = window.matchMedia('(min-width: 768px)');
    const update = () => publish(wide.matches);
    sheets.set(el, bottomOnWide);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      sheets.delete(el);
      update();
    };
  }, [ref, bottomOnWide]);
}
