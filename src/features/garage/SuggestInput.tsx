import { useId, useState, type KeyboardEvent } from 'react';

const FIELD =
  'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';

interface Props<T> {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onPick: (item: T) => void;
  // Suggestions pour la saisie en cours (déjà classées).
  suggest: (query: string) => T[];
  textOf: (item: T) => string;
  // Précision affichée sous le nom d'une suggestion.
  detailOf?: (item: T) => string | undefined;
  placeholder?: string;
  maxLength?: number;
}

// Champ de saisie libre avec suggestions tolérantes aux fautes de frappe : la liste s'ouvre sous le champ, au clavier comme au toucher.
export function SuggestInput<T>({ label, value, onChange, onPick, suggest, textOf, detailOf, placeholder, maxLength = 40 }: Props<T>) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const items = open ? suggest(value) : [];
  const expanded = open && items.length > 0;

  const pick = (item: T) => {
    onPick(item);
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (items.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((current) => (e.key === 'ArrowDown' ? (current + 1) % items.length : (current - 1 + items.length) % items.length));
    } else if (e.key === 'Enter' && expanded && active >= 0) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === 'Escape' && expanded) {
      // Referme la liste sans fermer le panneau.
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="block space-y-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `${id}-opt-${active}` : undefined}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        className={`${FIELD} bg-surface`}
      />
      <ul id={listId} role="listbox" aria-label={`Suggestions : ${label}`} hidden={!expanded} className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {items.map((item, index) => (
          <li
            key={textOf(item)}
            id={`${id}-opt-${index}`}
            role="option"
            aria-selected={index === active}
            // Garde le focus dans le champ : la liste ne doit pas se refermer avant le choix.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(item)}
            className={`flex min-h-11 cursor-pointer flex-col justify-center px-4 py-1.5 ${index === active ? 'bg-accent text-accent-fg' : 'hover:bg-surface-2'}`}
          >
            <span className="break-words">{textOf(item)}</span>
            {detailOf?.(item) && <span className={`text-xs ${index === active ? 'text-accent-fg' : 'text-muted'}`}>{detailOf(item)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
