import { useEffect, useRef, useState } from 'react';
import { MAX_NOTES_CHARS } from '@/features/exchange/groadFile';

interface Props {
  value: string;
  onSave: (text: string) => void;
}

// Notes libres sur un parcours ou une trace : enregistrées en quittant le champ (et à la fermeture de la fiche).
export function NotesField({ value, onSave }: Props) {
  const [text, setText] = useState(value);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };

  useEffect(() => setText(value), [value]);
  useEffect(
    () => () => {
      const { text: current, value: saved, onSave: save } = latest.current;
      if (current.trim() !== saved.trim()) save(current.trim());
    },
    [],
  );

  return (
    <div className="space-y-1">
      <textarea
        value={text}
        maxLength={MAX_NOTES_CHARS}
        rows={4}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== value.trim() && onSave(text.trim())}
        placeholder="Conditions, passages à connaître, souvenirs…"
        aria-label="Notes sur le parcours"
        className="min-h-24 w-full resize-y rounded-2xl bg-surface-2 px-4 py-3 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
      />
      <p className="px-1 text-xs text-muted">Enregistré sur l'appareil en quittant le champ. Inclus dans l'export Groad.</p>
    </div>
  );
}
