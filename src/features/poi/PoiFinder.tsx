import { RefreshCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { fitPoints } from '@/features/map/camera';
import { formatDistance } from '@/lib/format';
import { haversineM, type LngLat } from '@/lib/geo';
import { scrollBehavior } from '@/lib/motion';
import { POI_INFO, type Poi, type PoiKind } from './poi';
import { usePoiMapStore, type PoiTarget } from './poiMapStore';
import { locateOnLine, type Located } from './poiPosition';
import { SEARCHABLE, type Found } from './poiQuery';

export const POI_BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

export function PoiGlyph({ kind }: { kind: PoiKind }) {
  const { glyph, color } = POI_INFO[kind];
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl text-xl text-white" style={{ background: color }}>
      {glyph}
    </span>
  );
}

// Catégorie du lieu en petites capitales au-dessus de son nom ; omise quand le nom la dit déjà.
export function PoiKindText({ kind, name }: { kind: PoiKind; name?: string }) {
  const label = POI_INFO[kind].label;
  if (name && name.trim().toLowerCase() === label.toLowerCase()) return null;
  return <span className="block text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</span>;
}

const RADII = { along: [500, 1000, 3000], around: [1000, 3000, 10000] } as const;
// Nombre de résultats listés et affichés sur la carte.
const MAX_SHOWN = 30;

type Result = Found & Located & { fromAroundM: number };

interface Props {
  // Ligne servant à chercher « sur le parcours » et à situer les résultats ; vide pour ne chercher qu'autour d'un point.
  line: LngLat[];
  known: Poi[];
  onAdd?: (poi: Omit<Poi, 'id'>) => void;
  // Retire un point d'intérêt déjà ajouté (par son identifiant).
  onRemove?: (id: string) => void;
  // Où la fiche d'un lieu touché sur la carte l'ajoute ; sans cela la carte montre les résultats sans pouvoir les ajouter.
  target?: PoiTarget;
  around?: LngLat | null;
  // Distance déjà parcourue le long de la ligne (navigation) : ce qui est derrière est écarté.
  fromM?: number;
  renderExtra?: (result: Result) => ReactNode;
}

// Recherche de lieux (stations, commerces…) le long du parcours ou autour d'un point.
export function PoiFinder({ line, known, onAdd, onRemove, target, around = null, fromM, renderExtra }: Props) {
  const online = useOnlineStatus();
  const focus = usePoiMapStore((s) => (s.focus?.origin === 'result' ? s.focus.id : null));
  const rows = useRef(new Map<string, HTMLLIElement>());
  const hasLine = line.length >= 2;
  const [scope, setScope] = useState<'along' | 'around'>(hasLine ? 'along' : 'around');
  const [kind, setKind] = useState<PoiKind>('fuel');
  const [radius, setRadius] = useState<number>(1000);
  const [results, setResults] = useState<Result[] | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  // Les résultats restent sur la carte quand le panneau se ferme (pour la voir en entier) ; une barre permet de les effacer.
  useEffect(() => {
    usePoiMapStore.getState().setFinderOpen(true);
    return () => usePoiMapStore.getState().setFinderOpen(false);
  }, []);

  // Un lieu touché sur la carte est mis en évidence dans la liste.
  useEffect(() => {
    if (focus) rows.current.get(focus)?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  }, [focus]);

  const effectiveScope = scope === 'along' && hasLine ? 'along' : 'around';
  const canAround = around !== null;
  const radii = RADII[effectiveScope];

  const change = (patch: () => void) => {
    patch();
    setResults(null);
    usePoiMapStore.getState().setResults([], null);
  };

  const run = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setProgress(null);
    setError(null);
    try {
      const search = await import('./poiSearch');
      const onProgress = (done: number, total: number) => setProgress([done, total]);
      const found: Found[] =
        effectiveScope === 'along'
          ? await search.searchAlong(kind, line, radius, abort.signal, onProgress)
          : await search.searchAround(kind, around!, radius, abort.signal, onProgress);
      const origin = around ?? line[0];
      const located: Result[] = locateOnLine(line, found).map((f) => ({ ...f, fromAroundM: haversineM(origin, f.lngLat) }));
      const sorted = located
        .filter((f) => (effectiveScope === 'along' ? f.offM <= radius + 50 : true))
        .filter((f) => fromM === undefined || effectiveScope === 'around' || f.alongM >= fromM - 50)
        .sort((a, b) => {
          if (effectiveScope === 'around') return a.fromAroundM - b.fromAroundM;
          return fromM === undefined ? a.offM - b.offM : a.alongM - b.alongM;
        })
        // Un même lieu peut être décrit à la fois par un point et par un bâtiment.
        .filter((f, i, all) => !all.slice(0, i).some((p) => p.name === f.name && haversineM(p.lngLat, f.lngLat) < 60));
      setResults(sorted);
      usePoiMapStore.getState().setResults(
        sorted.slice(0, MAX_SHOWN).map(({ id, kind, name, lngLat }) => ({ id, kind, name, lngLat })),
        target ?? null,
      );
    } catch (e) {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'La recherche a échoué.');
    } finally {
      if (!abort.signal.aborted) setRunning(false);
    }
  };

  const added = (lngLat: LngLat) => known.find((p) => haversineM(p.lngLat, lngLat) < 25);

  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3">
      <div role="radiogroup" aria-label="Catégorie" className="no-scrollbar flex gap-2 overflow-x-auto">
        {SEARCHABLE.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            aria-label={POI_INFO[k].label}
            title={POI_INFO[k].label}
            onClick={() => change(() => setKind(k))}
            className={`${POI_BUTTON} shrink-0 ${kind === k ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'}`}
          >
            {POI_INFO[k].glyph} {kind === k && POI_INFO[k].label}
          </button>
        ))}
      </div>

      {hasLine && canAround && (
        <div role="radiogroup" aria-label="Zone de recherche" className="grid grid-cols-2 gap-2">
          {(['along', 'around'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={effectiveScope === s}
              onClick={() => change(() => { setScope(s); setRadius(RADII[s][1]); })}
              className={`${POI_BUTTON} ${effectiveScope === s ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'}`}
            >
              {s === 'along' ? 'Sur le parcours' : 'Autour'}
            </button>
          ))}
        </div>
      )}

      <div role="radiogroup" aria-label="Distance maximale" className="flex gap-2">
        {radii.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={radius === r}
            onClick={() => change(() => setRadius(r))}
            className={`${POI_BUTTON} flex-1 ${radius === r ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'}`}
          >
            {formatDistance(r)}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => void run()}
        disabled={running || (effectiveScope === 'around' && !canAround)}
        className={`${POI_BUTTON} w-full bg-accent font-semibold text-accent-fg disabled:opacity-50`}
      >
        {running ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
        {running ? `Recherche…${progress ? ` ${progress[0]}/${progress[1]}` : ''}` : 'Rechercher'}
      </button>
      {!online && <p className="text-xs text-muted">Hors ligne : seuls les lieux des zones de carte téléchargées sont disponibles.</p>}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      {results && results.length === 0 && <p className="text-sm text-muted">Rien trouvé dans cette zone.</p>}
      {results && results.length > 0 && (
        <ul className="space-y-1.5">
          {results.slice(0, MAX_SHOWN).map((r) => {
            const already = added(r.lngLat);
            return (
            <li
              key={r.id}
              ref={(el) => {
                if (el) rows.current.set(r.id, el);
                else rows.current.delete(r.id);
              }}
              className={`flex items-center gap-2 rounded-2xl bg-surface p-2 ${focus === r.id ? 'ring-2 ring-accent' : ''}`}
            >
              <button
                type="button"
                onClick={() => {
                  usePoiMapStore.getState().setFocus({ origin: 'result', id: r.id });
                  fitPoints([r.lngLat]);
                }}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
              >
                <PoiGlyph kind={r.kind} />
                <span className="min-w-0">
                  <PoiKindText kind={r.kind} name={r.name} />
                  <span className="block truncate text-sm font-medium">{r.name}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {effectiveScope === 'around'
                      ? `à ${formatDistance(r.fromAroundM)}`
                      : fromM !== undefined
                        ? `dans ${formatDistance(Math.max(0, r.alongM - fromM))} · à ${formatDistance(r.offM)} du parcours`
                        : `km ${(r.alongM / 1000).toFixed(1)} · à ${formatDistance(r.offM)} du tracé`}
                  </span>
                </span>
              </button>
              {renderExtra?.(r)}
              {onAdd &&
                (already ? (
                  onRemove ? (
                    <button
                      type="button"
                      aria-label={`Retirer ${already.name} du parcours`}
                      onClick={() => onRemove(already.id)}
                      className={`${POI_BUTTON} shrink-0 bg-surface-2`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      Retirer
                    </button>
                  ) : (
                    <span className="px-2 text-xs text-muted">Ajouté</span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => onAdd({ kind: r.kind, name: r.name, lngLat: r.lngLat })}
                    className={`${POI_BUTTON} shrink-0 bg-accent text-accent-fg`}
                  >
                    Ajouter
                  </button>
                ))}
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
