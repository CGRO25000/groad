import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { refreshSheetHeight } from '@/app/useSheetHeight';

interface Props {
  collapsed: boolean;
  onToggle: () => void;
  // Ce que la feuille cache une fois réduite, pour le libellé d'accessibilité.
  what?: string;
  showOnWide?: boolean;
  // Glisser la poignée : renvoie true si la feuille a géré le geste elle-même (changement de hauteur).
  onDrag?: (direction: 'up' | 'down') => boolean;
}

type Direction = 'up' | 'down';
// « min » : seule la poignée reste en bas de l'écran ; « full » : la feuille occupe tout l'écran (styles dans index.css).
type Snap = 'min' | 'full' | null;

// En deçà, c'est un toucher ; au-delà de DRAG_PX (ou en lancer rapide), un glissé qui change l'état de la feuille.
const TAP_PX = 6;
const DRAG_PX = 28;
const FLICK_PX_PER_MS = 0.45;
// Un grand glissé (long, ou lancer très rapide) va jusqu'au bout au lieu d'un seul cran.
const FAR_FLICK_PX_PER_MS = 1.1;
const FAR_FLICK_MIN_PX = 90;
const SETTLE_MS = 240;
const SETTLE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
// Amplitude maximale d'un étirement de la feuille qui ne peut pas aller plus loin dans ce sens.
const STRETCH_PX = 56;
// Marge gardée en haut de l'écran quand la feuille grandit sous le doigt.
const TOP_GAP_PX = 24;

interface Gesture {
  startY: number;
  lastY: number;
  lastT: number;
  speed: number;
  sheet: HTMLElement | null;
  // Décalage vertical suivi par transformation (vers le bas) et hauteur imposée (vers le haut, 0 = celle de la feuille).
  offset: number;
  height: number;
  startH: number;
  minH: number;
  canGrow: boolean;
  inlineHeight: string;
  inlineMaxHeight: string;
  frame: number;
}

const startGesture = (sheet: HTMLElement | null, y: number, t: number, minH: number, canGrow: boolean): Gesture => ({
  startY: y,
  lastY: y,
  lastT: t,
  speed: 0,
  sheet,
  offset: 0,
  height: 0,
  startH: sheet?.offsetHeight ?? 0,
  minH,
  canGrow,
  inlineHeight: sheet?.style.height ?? '',
  inlineMaxHeight: sheet?.style.maxHeight ?? '',
  frame: 0,
});

// Étirement d'une feuille qui ne peut pas aller plus loin vers le haut (déjà tout en haut).
const stretch = (dy: number): number => -Math.min(STRETCH_PX, Math.sqrt(-dy) * 4);

const draw = (g: Gesture) => {
  g.frame = 0;
  const sheet = g.sheet;
  if (!sheet) return;
  sheet.style.transform = g.offset ? `translate3d(0, ${g.offset}px, 0)` : '';
  sheet.style.height = g.height ? `${g.height}px` : g.inlineHeight;
  sheet.style.maxHeight = g.height ? 'none' : g.inlineMaxHeight;
};

// Ramène la feuille de `from` px à sa place, en douceur : la transformation seule est animée (pas de recalcul de mise en page).
function settle(sheet: HTMLElement, from: number) {
  sheet.dataset.settling = '';
  sheet.style.transition = 'none';
  sheet.style.transform = `translate3d(0, ${from}px, 0)`;
  void sheet.getBoundingClientRect();
  sheet.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}`;
  sheet.style.transform = '';
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    sheet.removeEventListener('transitionend', onEnd);
    sheet.style.transition = '';
    sheet.style.willChange = '';
    delete sheet.dataset.settling;
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === sheet && event.propertyName === 'transform') finish();
  };
  sheet.addEventListener('transitionend', onEnd);
  window.setTimeout(finish, SETTLE_MS + 120);
}

// Poignée en haut d'une feuille du bas (mobile) : la feuille suit le doigt, vers le bas comme vers le haut.
// Un cran par glissé (agrandie, réduite…) ; un grand glissé l'emmène tout en haut de la page ou tout en bas, ne laissant que la poignée.
export function SheetHandle({ collapsed, onToggle, what = 'le panneau', onDrag, showOnWide = false }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [snap, setSnap] = useState<Snap>(null);

  useLayoutEffect(() => {
    const sheet = ref.current?.closest('section');
    if (!sheet || !snap) return;
    sheet.dataset.snap = snap;
    return () => {
      delete sheet.dataset.snap;
    };
  }, [snap]);

  // Quand la poignée n'est plus affichée (grand écran, clavier ouvert) la feuille reprend sa taille normale.
  useEffect(() => {
    const release = () => {
      if (ref.current?.offsetParent === null) setSnap(null);
    };
    release();
    window.addEventListener('resize', release);
    return () => window.removeEventListener('resize', release);
  }, [showOnWide]);

  // Nouvel état de la feuille ; `direction` null = simple toucher.
  const apply = (direction: Direction | null, far: boolean) => {
    flushSync(() => {
      if (direction === null) {
        if (snap) setSnap(null);
        else onToggle();
        return;
      }
      if (direction === 'up') {
        if (snap === 'full') return;
        if (!far && snap === 'min') {
          setSnap(null);
          return;
        }
        if (!far && !snap && onDrag?.('up')) return;
        if (!far && !snap && collapsed) {
          onToggle();
          return;
        }
        setSnap('full');
        if (collapsed) onToggle();
        return;
      }
      if (snap === 'min') return;
      if (far) {
        setSnap('min');
        return;
      }
      if (snap === 'full') {
        setSnap(null);
        return;
      }
      if (onDrag?.('down')) return;
      if (collapsed) setSnap('min');
      else onToggle();
    });
  };

  // Termine le geste : applique le nouvel état puis anime de la position où la feuille a été lâchée à sa place (le bas reste collé en bas de l'écran).
  const finish = (g: Gesture, direction: Direction | null | 'none', far: boolean) => {
    const sheet = g.sheet;
    if (g.frame) {
      cancelAnimationFrame(g.frame);
      draw(g);
    }
    const before = sheet?.getBoundingClientRect().top ?? 0;
    if (sheet) {
      sheet.style.transform = '';
      sheet.style.height = g.inlineHeight;
      sheet.style.maxHeight = g.inlineMaxHeight;
      delete sheet.dataset.dragging;
    }
    if (direction !== 'none') apply(direction, far);
    if (!sheet) return;
    const from = before - sheet.getBoundingClientRect().top;
    if (Math.abs(from) > 0.5) settle(sheet, from);
    else {
      sheet.style.transition = '';
      sheet.style.willChange = '';
      delete sheet.dataset.settling;
    }
    refreshSheetHeight();
  };

  const keyboardStep = (key: string): [Direction, boolean] | null => {
    if (key === 'ArrowUp') return ['up', false];
    if (key === 'ArrowDown') return ['down', false];
    if (key === 'Home') return ['up', true];
    if (key === 'End') return ['down', true];
    return null;
  };

  return (
    <button
      ref={ref}
      type="button"
      data-sheet-handle=""
      aria-label={collapsed || snap === 'min' ? `Agrandir ${what}` : `Réduire ${what} pour voir la carte`}
      aria-expanded={!collapsed && snap !== 'min'}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const sheet = e.currentTarget.closest('section');
        gesture.current = startGesture(sheet, e.clientY, e.timeStamp, e.currentTarget.offsetHeight, snap !== 'full');
        e.currentTarget.setPointerCapture(e.pointerId);
        if (sheet) {
          sheet.dataset.settling = '';
          sheet.dataset.dragging = '';
          sheet.style.transition = 'none';
          sheet.style.transform = '';
          sheet.style.willChange = 'transform';
        }
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g) return;
        const dt = Math.max(1, e.timeStamp - g.lastT);
        g.speed = 0.6 * g.speed + 0.4 * ((e.clientY - g.lastY) / dt);
        g.lastY = e.clientY;
        g.lastT = e.timeStamp;
        const dy = e.clientY - g.startY;
        if (Math.abs(dy) < TAP_PX) {
          // Un toucher à peine tremblé ne déplace pas la feuille.
          g.offset = 0;
          g.height = 0;
        } else if (dy < 0 && g.canGrow) {
          // Vers le haut la feuille grandit sous le doigt, jusqu'en haut de la page.
          g.offset = 0;
          g.height = Math.max(g.startH, Math.min(g.startH - dy, window.innerHeight - TOP_GAP_PX));
        } else {
          // Vers le bas elle descend avec lui, jusqu'à ne laisser que la poignée.
          g.height = 0;
          g.offset = dy >= 0 ? Math.min(dy, Math.max(0, g.startH - g.minH)) : stretch(dy);
        }
        if (!g.frame) g.frame = requestAnimationFrame(() => draw(g));
      }}
      onPointerUp={(e) => {
        const g = gesture.current;
        gesture.current = null;
        if (!g) return;
        const dy = e.clientY - g.startY;
        const flick = Math.abs(g.speed) > FLICK_PX_PER_MS && Math.abs(dy) > 12;
        if (Math.abs(dy) < TAP_PX && !flick) finish(g, null, false);
        else if (Math.abs(dy) > DRAG_PX || flick) {
          const far = Math.abs(dy) > Math.min(window.innerHeight * 0.35, 320) || (Math.abs(g.speed) > FAR_FLICK_PX_PER_MS && Math.abs(dy) > FAR_FLICK_MIN_PX);
          finish(g, (flick ? g.speed : dy) < 0 ? 'up' : 'down', far);
        } else finish(g, 'none', false);
      }}
      onPointerCancel={() => {
        const g = gesture.current;
        gesture.current = null;
        if (g) finish(g, 'none', false);
      }}
      onKeyDown={(e) => {
        const step = keyboardStep(e.key);
        if (!step) return;
        e.preventDefault();
        finish(startGesture(e.currentTarget.closest('section'), 0, 0, 0, snap !== 'full'), step[0], step[1]);
      }}
      onClick={(e) => {
        if (e.detail === 0) finish(startGesture(e.currentTarget.closest('section'), 0, 0, 0, snap !== 'full'), null, false);
      }}
      className={`grid h-11 w-full shrink-0 touch-none place-items-center rounded-t-3xl focus-visible:outline-2 focus-visible:outline-accent ${showOnWide ? '' : 'md:hidden'}`}
    >
      <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-line" />
    </button>
  );
}
