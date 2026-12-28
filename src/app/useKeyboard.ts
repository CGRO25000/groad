// En deçà, la fenêtre visible n'a pas perdu assez de hauteur pour que ce soit un clavier (barre d'adresse qui se replie…).
const MIN_KEYBOARD_PX = 120;
const CLOSE_DELAY_MS = 160;
// Le temps que le clavier finisse de s'ouvrir, le champ actif est ramené dans la zone visible à chaque changement de fenêtre.
const REVEAL_WINDOW_MS = 1200;

export interface KeyboardMetrics {
  open: boolean;
  // Hauteur masquée en bas de la page (clavier qui se superpose) ; nulle quand la page se redimensionne d'elle-même ou sans clavier.
  inset: number;
  // Hauteur de la zone visible, clavier déduit.
  height: number;
}

interface MetricsInput {
  layoutHeight: number;
  viewportHeight: number;
  viewportTop: number;
  // Hauteur de la zone visible quand aucun champ n'est actif.
  baselineHeight: number;
  fieldFocused: boolean;
}

export function keyboardMetrics({ layoutHeight, viewportHeight, viewportTop, baselineHeight, fieldFocused }: MetricsInput): KeyboardMetrics {
  const inset = Math.max(0, Math.round(layoutHeight - viewportHeight - viewportTop));
  const shrink = baselineHeight - viewportHeight;
  const open = fieldFocused && (inset >= MIN_KEYBOARD_PX || shrink >= MIN_KEYBOARD_PX);
  return { open, inset: open ? inset : 0, height: Math.round(viewportHeight) };
}

const NO_KEYBOARD_TYPES = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image', 'hidden']);

// Champ qui ouvre le clavier à l'écran.
export function isTextField(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  return element instanceof HTMLInputElement && !NO_KEYBOARD_TYPES.has(element.type) && !element.readOnly && !element.disabled;
}

// Referme le clavier (par exemple une fois un lieu choisi, pour voir la carte).
export function dismissKeyboard(): void {
  const active = document.activeElement;
  if (isTextField(active)) active.blur();
}

function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight + 1) return parent;
  }
  return null;
}

// Fait défiler la feuille (et elle seule) pour que le champ ne reste pas sous le clavier.
function reveal(field: HTMLElement): void {
  const parent = scrollParent(field);
  if (!parent) return;
  const viewport = window.visualViewport;
  const box = field.getBoundingClientRect();
  const frame = parent.getBoundingClientRect();
  const top = Math.max(frame.top, viewport?.offsetTop ?? 0);
  const bottom = Math.min(frame.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight));
  if (box.top < top + 8 || box.bottom > bottom - 8) parent.scrollBy({ top: (box.top + box.bottom) / 2 - (top + bottom) / 2, behavior: 'smooth' });
}

// Publie l'état du clavier : attribut data-keyboard sur la page, et variables --kb-h (hauteur masquée) et --vv-h (zone visible) pour les feuilles du bas.
// Un toucher sur la carte referme le clavier, et le champ actif reste visible dans sa feuille.
export function bootKeyboard(): () => void {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  let open = false;
  let baseline = viewport?.height ?? window.innerHeight;
  let baselineWidth = window.innerWidth;
  let closeTimer = 0;
  let revealTimer = 0;
  let revealUntil = 0;
  let field: HTMLElement | null = null;

  const publish = (next: KeyboardMetrics) => {
    window.clearTimeout(closeTimer);
    const apply = () => {
      if (next.open) {
        root.dataset.keyboard = '';
        root.style.setProperty('--kb-h', `${next.inset}px`);
        root.style.setProperty('--vv-h', `${next.height}px`);
      } else {
        delete root.dataset.keyboard;
        root.style.removeProperty('--kb-h');
        root.style.removeProperty('--vv-h');
      }
      open = next.open;
    };
    // Passer d'un champ à l'autre referme brièvement le clavier : on attend avant d'effacer l'état ouvert.
    if (!next.open && open) closeTimer = window.setTimeout(apply, CLOSE_DELAY_MS);
    else apply();
  };

  const update = () => {
    const focused = isTextField(document.activeElement);
    const height = viewport?.height ?? window.innerHeight;
    if (!focused && (height > baseline || window.innerWidth !== baselineWidth)) {
      baseline = height;
      baselineWidth = window.innerWidth;
    }
    publish(keyboardMetrics({ layoutHeight: root.clientHeight, viewportHeight: height, viewportTop: viewport?.offsetTop ?? 0, baselineHeight: baseline, fieldFocused: focused }));
    if (field && Date.now() < revealUntil && field.isConnected) reveal(field);
  };

  const onFocusIn = (event: FocusEvent) => {
    if (!isTextField(event.target as Element | null)) return;
    field = event.target as HTMLElement;
    revealUntil = Date.now() + REVEAL_WINDOW_MS;
    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(() => field?.isConnected && reveal(field), 350);
    update();
  };

  const onPointerDown = (event: PointerEvent) => {
    if ((event.target as Element | null)?.closest?.('canvas.maplibregl-canvas')) dismissKeyboard();
  };

  viewport?.addEventListener('resize', update);
  viewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', update);
  document.addEventListener('pointerdown', onPointerDown, true);
  return () => {
    window.clearTimeout(closeTimer);
    window.clearTimeout(revealTimer);
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', update);
    document.removeEventListener('pointerdown', onPointerDown, true);
    delete root.dataset.keyboard;
    root.style.removeProperty('--kb-h');
    root.style.removeProperty('--vv-h');
  };
}
