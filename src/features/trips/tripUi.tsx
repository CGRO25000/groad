import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SECTION_CARD, SectionTitle } from '@/components/SectionCard';

export const FIELD =
  'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
export const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';
export const PRIMARY =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
export const ICON =
  'grid size-11 shrink-0 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';
export const CHIP = 'min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
// Le fond par défaut de BUTTON l'emporte sur un fond ajouté après lui : un bouton actif ou validé doit forcer ses couleurs.
export const ON = 'bg-accent! text-accent-fg!';
export const DONE = 'bg-emerald-600! text-white!';

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-base leading-5 font-semibold tabular-nums break-words">{value}</div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

export function Block({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={`space-y-3 ${SECTION_CARD}`}>
      {title && <SectionTitle>{title}</SectionTitle>}
      {children}
    </section>
  );
}

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}

// Choix unique présenté en pastilles.
export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={String(option.id)}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          onClick={() => onChange(option.id)}
          className={`${CHIP} ${value === option.id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface CommitFieldProps {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  multiline?: boolean;
  type?: 'text' | 'time' | 'date' | 'tel';
  inputMode?: 'numeric' | 'decimal';
  maxLength?: number;
  placeholder?: string;
}

// Champ enregistré à la sortie (ou à Entrée) plutôt qu'à chaque frappe ; il suit la valeur enregistrée tant qu'on n'y écrit pas.
export function CommitField({ label, value, onCommit, multiline, type = 'text', inputMode, maxLength, placeholder }: CommitFieldProps) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const commit = () => {
    focused.current = false;
    if (draft !== value) onCommit(draft);
  };
  const shared = {
    value: draft,
    maxLength,
    placeholder,
    onFocus: () => {
      focused.current = true;
    },
    onBlur: commit,
  };

  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {multiline ? (
        <textarea rows={3} {...shared} onChange={(e) => setDraft(e.target.value)} className={`${FIELD} resize-y py-2`} />
      ) : (
        <input
          type={type}
          inputMode={inputMode}
          {...shared}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className={FIELD}
        />
      )}
    </label>
  );
}

// Nombre saisi avec une virgule ou un point ; null pour un champ vide ou invalide.
export function parseNumber(text: string): number | null {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  if (clean === '') return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : null;
}
