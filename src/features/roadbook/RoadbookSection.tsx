import { BookOpen, Download, MessageSquarePlus, Printer } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { MAX_COMMENT_CHARS } from '@/features/exchange/groadFile';
import { useMarksStore } from '@/features/marks/marksStore';
import { downloadFile, type ExportFile } from '@/features/exchange/exchangeActions';
import { useRoutesStore } from '@/features/routes/routesStore';
import type { Route } from '@/features/routes/types';
import { fileSlug } from '@/features/exchange/gpx';
import { formatDistance } from '@/lib/format';
import { buildRoadbook, roadbookHtml, type RoadbookRow } from './roadbook';

const BUTTON =
  'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

interface PreviewProps {
  title: string;
  openLabel: string;
  // Recalcule le document quand ce paramètre change (le parcours ou le voyage concerné).
  version: unknown;
  build: () => ExportFile;
}

// Aperçu d'un document HTML (road book), impression ou PDF depuis le navigateur, et enregistrement en fichier.
export function DocumentPreview({ title, openLabel, version, build }: PreviewProps) {
  const [open, setOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const file = useMemo(() => (open ? build() : null), [open, version]);

  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`${BUTTON} w-full ${open ? 'bg-accent text-accent-fg' : ''}`}
      >
        <BookOpen className="size-4" aria-hidden="true" />
        {open ? 'Masquer le road book' : openLabel}
      </button>
      {file && (
        <>
          {/* Document statique sans script : same-origin et modals servent seulement à l'impression. */}
          <iframe
            ref={frame}
            title={title}
            srcDoc={file.content}
            sandbox="allow-same-origin allow-modals"
            className="h-[55dvh] w-full rounded-2xl bg-white ring-1 ring-line"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                frame.current?.contentWindow?.focus();
                frame.current?.contentWindow?.print();
              }}
              className={BUTTON}
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimer / PDF
            </button>
            <button type="button" onClick={() => downloadFile(file)} className={BUTTON}>
              <Download className="size-4" aria-hidden="true" />
              Enregistrer
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Commentaire d'une ligne du road book : enregistré en quittant le champ, vide = commentaire retiré.
function CommentRow({ route, row }: { route: Route; row: RoadbookRow }) {
  const saved = route.rbNotes?.[row.key] ?? '';
  const [text, setText] = useState(saved);

  const save = () => {
    const next = text.trim();
    if (next === saved) return;
    const rbNotes = { ...route.rbNotes };
    if (next) rbNotes[row.key] = next;
    else delete rbNotes[row.key];
    void useRoutesStore.getState().save({ ...route, rbNotes: Object.keys(rbNotes).length > 0 ? rbNotes : undefined });
  };

  return (
    <li className="space-y-1 rounded-2xl bg-surface-2 p-2">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="shrink-0 font-semibold tabular-nums">{formatDistance(row.distanceM)}</span>
        <span className="min-w-0 flex-1 truncate">{row.text}</span>
      </div>
      <input
        type="text"
        value={text}
        maxLength={MAX_COMMENT_CHARS}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        placeholder="Commentaire"
        aria-label={`Commentaire à ${formatDistance(row.distanceM)} : ${row.text}`}
        className="min-h-11 w-full rounded-xl bg-surface px-3 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
      />
    </li>
  );
}

// Liste des lignes du road book avec un champ de commentaire chacune.
function RoadbookComments({ route }: { route: Route }) {
  const [open, setOpen] = useState(false);
  const marks = useMarksStore((s) => s.marks);
  const rows = useMemo(() => (open ? buildRoadbook(route, marks).rows : []), [open, route.points, route.legs, route.pois, route.events, marks]);
  const count = Object.keys(route.rbNotes ?? {}).length;

  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${BUTTON} w-full ${open ? 'bg-accent text-accent-fg' : ''}`}>
        <MessageSquarePlus className="size-4" aria-hidden="true" />
        {open ? 'Terminer les commentaires' : `Commenter le road book${count > 0 ? ` (${count})` : ''}`}
      </button>
      {open && (
        <>
          <p className="text-xs text-muted">
            Chaque commentaire s'affiche sur sa ligne du road book, à l'impression et pendant la navigation. Si vous modifiez le tracé, les lignes déplacées peuvent perdre leur commentaire.
          </p>
          <ul className="space-y-2">
            {rows.map((row) => (
              <CommentRow key={row.key} route={route} row={row} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// Road book d'un parcours.
export function RoadbookSection({ route }: { route: Route }) {
  const marks = useMarksStore((s) => s.marks);
  const version = useMemo(() => ({ route, marks }), [route, marks]);
  return (
    <div className="space-y-3">
      <DocumentPreview
        title={`Road book — ${route.name}`}
        openLabel="Générer le road book"
        version={version}
        build={() => ({ name: `roadbook-${fileSlug(route.name)}.html`, mime: 'text/html', content: roadbookHtml(buildRoadbook(route, marks)) })}
      />
      <RoadbookComments route={route} />
    </div>
  );
}
