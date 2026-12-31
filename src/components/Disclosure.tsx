import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { SectionTitle } from './SectionCard';

interface Props {
  title: string;
  // Réglages en cours, lisibles sans déplier.
  summary?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

// Section repliable sur téléphone (le titre et le résumé restent visibles, un toucher la déplie) ; toujours dépliée sur grand écran.
export function Disclosure({ title, summary, defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  return (
    <div className="rounded-3xl p-1.5 ring-1 ring-line md:p-4">
      <SectionTitle className="mb-3 max-md:hidden">{title}</SectionTitle>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface-2 px-4 text-left focus-visible:outline-2 focus-visible:outline-accent md:hidden"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          {summary && <span className="block truncate text-xs text-muted">{summary}</span>}
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id={id} className={`space-y-3 md:mt-0 md:block ${open ? 'mt-3' : 'hidden'}`}>
        {children}
      </div>
    </div>
  );
}
