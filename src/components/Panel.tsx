import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useSheetHeight } from '@/app/useSheetHeight';
import { SheetHandle } from './SheetHandle';
import { SECTION_CARD, SectionTitle } from './SectionCard';

interface Props {
  title: string;
  children: ReactNode;
  // Sur mobile, ouvre la feuille à mi-hauteur pour laisser voir la carte ; glisser la poignée vers le haut l'agrandit.
  peek?: boolean;
}

// Feuille du bas sur mobile (réductible par sa poignée pour voir la carte), panneau latéral sur grand écran. La carte reste utilisable derrière.
export function Panel({ title, children, peek = false }: Props) {
  const closePanel = useUiStore((s) => s.closePanel);
  const collapsed = useUiStore((s) => s.panelCollapsed);
  const [tall, setTall] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useSheetHeight(sheetRef);

  // Un autre écran du même panneau (liste puis détail) s'ouvre en haut, pas là où la liste avait été défilée.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [title]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [closePanel]);

  return (
    <section
      ref={sheetRef}
      role="dialog"
      aria-label={title}
      className={`animate-sheet fixed inset-x-0 bottom-0 z-30 flex ${peek && !tall ? 'max-h-[50dvh]' : 'max-h-[82dvh]'} flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:max-h-none md:w-96 md:rounded-3xl`}
    >
      <SheetHandle
        collapsed={collapsed}
        onToggle={() => useUiStore.getState().setPanelCollapsed(!collapsed)}
        onDrag={
          peek
            ? (direction) => {
                if (collapsed) return false;
                if (direction === 'up' && !tall) setTall(true);
                else if (direction === 'down' && tall) setTall(false);
                else return false;
                return true;
              }
            : undefined
        }
      />
      <header className="flex items-center justify-between gap-3 px-5 pb-2 max-md:pt-0 md:pt-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button
          ref={closeRef}
          type="button"
          aria-label="Fermer"
          onClick={closePanel}
          className="grid size-11 place-items-center rounded-full bg-surface-2 text-fg focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" />
        </button>
      </header>
      <div ref={bodyRef} className={`space-y-6 overflow-y-auto overscroll-contain px-5 pt-2 pb-[calc(var(--safe-bottom)+1.25rem)] ${collapsed ? 'max-md:hidden' : ''}`}>
        {children}
      </div>
      {collapsed && <div aria-hidden="true" className="h-[calc(var(--safe-bottom)+0.5rem)] md:hidden" />}
    </section>
  );
}

export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={SECTION_CARD}>
      <SectionTitle className="mb-3">{title}</SectionTitle>
      {children}
    </div>
  );
}
