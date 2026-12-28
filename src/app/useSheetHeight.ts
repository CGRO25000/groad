import { useEffect, useSyncExternalStore, type RefObject } from 'react';

// Feuilles du bas actuellement affichées : plusieurs peuvent coexister (panneau ouvert au-dessus de l'éditeur), la plus haute compte.
const sheets = new Map<HTMLElement, boolean>();

let height = 0;
const listeners = new Set<() => void>();

// Hauteur occupée en bas par les feuilles (px), sans lire le style calculé : utilisable à chaque image d'animation.
export const getSheetHeight = (): number => height;

function publish(wide: boolean) {
  const root = document.documentElement;
  let max = 0;
  for (const [el, bottomOnWide] of sheets) {
    // Pendant un glissé la hauteur change à chaque image : elle est publiée une fois au lâcher (refreshSheetHeight).
    if (el.dataset.dragging !== undefined) return;
    // Feuille plein écran : il ne reste plus de carte à cadrer, on garde une hauteur raisonnable.
    const h = el.dataset.snap === 'full' ? Math.min(el.offsetHeight, Math.round(window.innerHeight * 0.5)) : el.offsetHeight;
    if (!wide || bottomOnWide) max = Math.max(max, h);
  }
  if (sheets.size === 0) root.style.removeProperty('--sheet-h');
  else root.style.setProperty('--sheet-h', `${max}px`);
  if (max === height) return;
  height = max;
  for (const listener of listeners) listener();
}

// Republie la hauteur sans attendre un redimensionnement (fin d'un glissé de feuille).
export const refreshSheetHeight = (): void => publish(window.matchMedia('(min-width: 768px)').matches);

// Hauteur des feuilles du bas, suivie par les composants qui s'y placent (viseur de l'éditeur…).
export function useSheetHeightValue(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSheetHeight,
    () => 0,
  );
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
