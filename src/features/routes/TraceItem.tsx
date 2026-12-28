import { ChevronRight, Eye, EyeOff, Palette, Play, Trash2, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { IdentityPicker, TraceBadge } from '@/features/identity/TraceBadge';
import type { Identity } from '@/features/identity/identity';

export function Action({ label, icon: Icon, onClick, pressed }: { label: string; icon: LucideIcon; onClick: () => void; pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`grid size-11 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
        pressed ? 'bg-accent text-accent-fg' : 'bg-surface text-fg hover:ring-1 hover:ring-line'
      }`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}

function NavigateButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-base font-bold text-accent-fg shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <Play className="size-5 fill-current" aria-hidden="true" />
      Démarrer
    </button>
  );
}

// Liste vide : dit quoi faire, avec le bouton qui le fait.
export function EmptyAction({ text, label, onAction }: { text: string; label: string; onAction: () => void }) {
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-4 text-sm">
      <p className="text-muted">{text}</p>
      <button
        type="button"
        onClick={onAction}
        className="min-h-11 w-full rounded-2xl bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {label}
      </button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">{children}</p>;
}

// Petite étiquette sous le nom : voyage utilisant le parcours, étape…
export function Tag({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-fg ring-1 ring-line">{children}</span>;
}

interface ItemProps {
  name: string;
  identity: Identity;
  meta: ReactNode;
  tags?: ReactNode;
  rating?: ReactNode;
  shown: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onIdentity: (identity: Identity) => void;
  onNavigate: () => void;
  extra: ReactNode;
  remove: () => void;
}

// Ligne de liste commune aux parcours créés, aux étapes de voyage et aux traces enregistrées.
export function Item({ name, identity, meta, tags, rating, shown, onOpen, onToggle, onIdentity, onNavigate, extra, remove }: ItemProps) {
  const [picking, setPicking] = useState(false);
  return (
    <li className={`rounded-2xl bg-surface-2 p-3 ${shown ? 'ring-2 ring-accent' : ''}`}>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-accent">
        <TraceBadge identity={identity} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{name}</span>
          <span className="mt-0.5 block text-sm text-muted">{meta}</span>
          {tags && <span className="mt-1 flex flex-wrap gap-1">{tags}</span>}
        </span>
        {rating}
        <ChevronRight className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" />
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <NavigateButton onClick={onNavigate} />
        <Action label={shown ? 'Masquer de la carte' : 'Afficher seul sur la carte'} icon={shown ? Eye : EyeOff} pressed={shown} onClick={onToggle} />
        {extra}
        <Action label="Couleur et symbole" icon={Palette} pressed={picking} onClick={() => setPicking((v) => !v)} />
        <Action label="Supprimer" icon={Trash2} onClick={remove} />
      </div>
      {picking && (
        <div className="mt-2">
          <IdentityPicker value={identity} onChange={onIdentity} />
        </div>
      )}
    </li>
  );
}
