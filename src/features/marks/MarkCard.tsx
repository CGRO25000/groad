import { Crosshair, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { fitPoints } from '@/features/map/camera';
import { PhotosSection } from '@/features/photos/PhotosSection';
import { formatElevation } from '@/lib/format';
import { MARK_INFO, MARK_KINDS, MAX_MARK_NOTE, type Mark } from './marks';
import { useMarksStore } from './marksStore';

const clock = (at: number) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function Fiche({ mark }: { mark: Mark }) {
  const [note, setNote] = useState(mark.note ?? '');
  const latest = useRef(note);
  latest.current = note;
  const update = useMarksStore.getState().update;

  const saveNote = () => {
    const next = latest.current.trim();
    if (next !== (mark.note ?? '')) void update(mark.id, { note: next || undefined });
  };
  const close = () => {
    saveNote();
    useMarksStore.getState().focus(null);
  };

  return (
    <section aria-label="Repère" className="pointer-events-auto max-h-[62dvh] w-full space-y-3 overflow-y-auto rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-lg text-white" style={{ backgroundColor: MARK_INFO[mark.kind].color }}>
          {MARK_INFO[mark.kind].glyph}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{MARK_INFO[mark.kind].label}</h2>
          <p className="truncate text-xs text-muted">
            Posé à {clock(mark.at)}
            {mark.eleM != null && ` · ${formatElevation(mark.eleM)}`}
            {mark.accuracyM !== undefined && ` · ±${Math.round(mark.accuracyM)} m`}
          </p>
        </div>
        <button type="button" aria-label="Fermer le repère" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <div role="radiogroup" aria-label="Type de repère" className="flex flex-wrap gap-1.5">
        {MARK_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={mark.kind === kind}
            onClick={() => void update(mark.id, { kind })}
            className={`min-h-11 rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${mark.kind === kind ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
          >
            <span aria-hidden="true">{MARK_INFO[kind].glyph} </span>
            {MARK_INFO[kind].label}
          </button>
        ))}
      </div>

      <input
        type="text"
        value={note}
        maxLength={MAX_MARK_NOTE}
        onChange={(e) => setNote(e.target.value)}
        onBlur={saveNote}
        placeholder="Note (ex. ravin à gauche, barrière fermée)"
        aria-label="Note du repère"
        className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
      />

      <PhotosSection kind="mark" id={mark.id} compact />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => fitPoints([mark.lngLat])}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Crosshair className="size-4" aria-hidden="true" />
          Centrer
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Supprimer ce repère et ses photos ?')) void useMarksStore.getState().remove(mark.id);
          }}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium text-danger focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Supprimer
        </button>
      </div>
    </section>
  );
}

// Fiche du repère ouvert : type, note et photos, à remplir en un instant (le repère existe déjà).
export function MarkCard() {
  const mark = useMarksStore((s) => s.marks.find((m) => m.id === s.focusId) ?? null);
  return mark ? <Fiche key={mark.id} mark={mark} /> : null;
}
