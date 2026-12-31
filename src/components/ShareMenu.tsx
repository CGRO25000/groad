import { ArrowLeft, Share2, X, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useDialogKeys } from './useDialogKeys';

export interface ShareItem {
  id: string;
  label: string;
  // Une ligne sous le nom : ce que contient l'envoi ou à quoi il sert.
  hint?: string;
  icon: LucideIcon;
  // Action immédiate : le menu se ferme ensuite.
  onSelect?: () => void | Promise<void>;
  // Lien externe (messagerie, service en ligne).
  href?: string;
  disabled?: boolean;
  // Contenu affiché dans le menu à la place de la liste (QR code…), avec un retour.
  detail?: ReactNode;
}

export interface ShareGroup {
  title: string;
  items: ShareItem[];
}

const ROW = 'flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

function Row({ item, onPick }: { item: ShareItem; onPick: (item: ShareItem) => void }) {
  const Icon = item.icon;
  const content = (
    <>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{item.label}</span>
        {item.hint && <span className="block text-xs text-muted">{item.hint}</span>}
      </span>
    </>
  );
  if (item.href && !item.disabled) {
    return (
      <a href={item.href} target={item.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" onClick={() => setTimeout(() => onPick(item), 0)} className={ROW}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" disabled={item.disabled} onClick={() => onPick(item)} className={ROW}>
      {content}
    </button>
  );
}

interface Props {
  // Titre de la fenêtre (le nom de ce que l'on partage).
  title: string;
  groups: ShareGroup[];
  label?: string;
  // Remarque affichée en tête, pour ce qui change le contenu de l'envoi.
  note?: ReactNode;
}

// Un seul bouton pour tout envoyer ou exporter : la fenêtre range les choix par famille (envoyer, fichier, service).
export function ShareMenu({ title, groups, label = 'Partager ou exporter', note }: Props) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ShareItem | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setDetail(null);
  }, []);

  const pick = (item: ShareItem) => {
    if (item.detail) {
      setDetail(item);
      return;
    }
    close();
    if (item.onSelect) void item.onSelect();
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Share2 className="size-5" aria-hidden="true" />
        {label}
      </button>
      {open && createPortal(<Dialog title={title} groups={groups} note={note} detail={detail} closeRef={closeRef} onClose={close} onBack={() => setDetail(null)} onPick={pick} />, document.body)}
    </>
  );
}

interface DialogProps {
  title: string;
  groups: ShareGroup[];
  note?: ReactNode;
  detail: ShareItem | null;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onBack: () => void;
  onPick: (item: ShareItem) => void;
}

function Dialog({ title, groups, note, detail, closeRef, onClose, onBack, onPick }: DialogProps) {
  useDialogKeys(onClose, closeRef);
  // Échap ferme seulement cette fenêtre : le panneau en dessous (détail, voyage) reste ouvert.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 md:items-center" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Partager : ${title}`} className="max-h-[88dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl bg-surface p-4 pb-[calc(var(--safe-bottom)+1rem)] text-fg shadow-2xl ring-1 ring-line md:rounded-3xl">
        <div className="flex items-center gap-2">
          {detail && (
            <button type="button" aria-label="Retour" onClick={onBack} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
          )}
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{detail ? detail.label : title}</h2>
          <button ref={closeRef} type="button" aria-label="Fermer" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {detail ? (
          <div className="space-y-2">{detail.detail}</div>
        ) : (
          <>
            {note}
            {groups
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <section key={group.title} aria-label={group.title} className="space-y-0.5">
                  <h3 className="px-2 text-xs font-semibold tracking-wider text-muted uppercase">{group.title}</h3>
                  {group.items.map((item) => (
                    <Row key={item.id} item={item} onPick={onPick} />
                  ))}
                </section>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
