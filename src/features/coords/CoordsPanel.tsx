import { Copy, Crosshair, MapPinPlus, Navigation, Search, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { Panel, PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { startGps } from '@/features/gps/gpsService';
import { fitPoints } from '@/features/map/camera';
import { useViewStore } from '@/features/map/viewStore';
import { placeMark } from '@/features/marks/quickMark';
import { openQuickNav } from '@/features/quicknav/quickNav';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { formatElevation } from '@/lib/format';
import type { LngLat } from '@/lib/geo';
import { useCoordsStore } from './coordsStore';
import { coordRows, rescueMessage } from './message';
import { parseCoordinates, SYSTEM_LABEL } from './parse';
import { formatDecimal } from './projections';

const BUTTON = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';
const toast = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast('success', done);
  } catch {
    toast('error', 'Copie impossible sur cet appareil : recopiez la valeur à la main.');
  }
}

async function share(text: string): Promise<void> {
  if (typeof navigator.share !== 'function') return copy(text, 'Message copié.');
  try {
    await navigator.share({ title: 'Ma position', text });
  } catch (error) {
    if ((error as { name?: string }).name !== 'AbortError') toast('error', 'Le partage a échoué.');
  }
}

// Position actuelle dans les systèmes utiles aux secours (WGS84, Suisse LV95, France Lambert-93, plus code), copiable d'un geste ; et recherche par coordonnées.
export default function CoordsPanel() {
  const fix = useGpsStore((s) => s.fix);
  const status = useGpsStore((s) => s.status);
  const center = useViewStore((s) => s.center);
  const target = useCoordsStore((s) => s.target);
  const [source, setSource] = useState<'gps' | 'center'>(fix ? 'gps' : 'center');
  // Tant que l'utilisateur n'a rien choisi, le panneau passe de lui-même au GPS dès que la première position arrive.
  const chosen = useRef(false);
  const [query, setQuery] = useState('');

  // Le panneau ouvert demande la position : c'est le moment où l'on en a besoin.
  useEffect(() => {
    if (status === 'off') startGps();
  }, [status]);
  const hasFix = fix !== null;
  useEffect(() => {
    if (!hasFix) setSource('center');
    else if (!chosen.current) setSource('gps');
  }, [hasFix]);

  const point: LngLat = source === 'gps' && fix ? [fix.lng, fix.lat] : center;
  const rows = useMemo(() => coordRows(point), [point[0], point[1]]);
  const message = rescueMessage(point, { at: new Date(source === 'gps' && fix ? fix.timestamp : Date.now()), accuracyM: source === 'gps' ? fix?.accuracy : undefined, eleM: source === 'gps' ? fix?.altitude : undefined });
  const found = useMemo(() => parseCoordinates(query, fix ? [fix.lng, fix.lat] : center), [query, fix, center]);

  const show = () => {
    if (!found) return;
    useCoordsStore.getState().setTarget({ lngLat: found.lngLat, label: formatDecimal(found.lngLat) });
    fitPoints([found.lngLat], 'left');
  };
  const goThere = () => {
    if (!found) return;
    useUiStore.getState().closePanel();
    openQuickNav();
    useQuickNavStore.getState().setDestination({ lngLat: found.lngLat, label: formatDecimal(found.lngLat) });
  };

  return (
    <Panel title="Coordonnées" peek>
      <PanelSection title="Où suis-je ?">
        <div role="radiogroup" aria-label="Point affiché" className="mb-3 flex gap-2">
          {(
            [
              ['gps', 'Ma position GPS'],
              ['center', 'Centre de la carte'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={source === id}
              disabled={id === 'gps' && !fix}
              onClick={() => {
                chosen.current = true;
                setSource(id);
              }}
              className={`min-h-11 flex-1 rounded-2xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${source === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mb-2 text-sm text-muted" role="status">
          {source === 'gps' && fix
            ? `Précision ±${Math.round(fix.accuracy)} m${fix.altitude != null ? ` · altitude ${formatElevation(fix.altitude)}` : ''}`
            : status === 'searching'
              ? 'Recherche du signal GPS… la position du centre de la carte est affichée en attendant.'
              : 'Position du centre de la carte (touchez « Ma position » sur la carte pour utiliser le GPS).'}
        </p>
        <ul className="space-y-1.5">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-2 pl-3">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-muted">{row.label}</div>
                <div className="font-mono text-base font-semibold break-words tabular-nums" data-testid={`coord-${row.id}`}>
                  {row.value}
                </div>
              </div>
              <button type="button" aria-label={`Copier : ${row.label}`} onClick={() => void copy(row.value, 'Coordonnées copiées.')} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent">
                <Copy className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => void copy(message, 'Message de secours copié.')} className={BUTTON}>
            <Copy className="size-4" aria-hidden="true" />
            Copier le message
          </button>
          <button type="button" onClick={() => void share(message)} className={BUTTON}>
            <Share2 className="size-4" aria-hidden="true" />
            Partager
          </button>
        </div>
      </PanelSection>

      <PanelSection title="Aller à des coordonnées">
        <div className="flex items-center gap-1.5 rounded-2xl bg-surface-2 pl-4 focus-within:ring-2 focus-within:ring-accent">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            type="text"
            aria-label="Coordonnées à chercher"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="46.951, 7.439 · 2600000 1200000 · 8FVC9G8F+6W"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          {query && (
            <button type="button" aria-label="Effacer" onClick={() => setQuery('')} className="grid size-11 shrink-0 place-items-center rounded-full text-muted focus-visible:outline-2 focus-visible:outline-accent">
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="mt-1 px-1 text-xs text-muted">WGS84 (décimal ou degrés-minutes-secondes), suisses LV95 ou LV03, France Lambert-93, plus code (court : complété avec la zone affichée).</p>
        {query.trim().length >= 3 && (
          <div className="mt-2 space-y-2" role="status">
            {found ? (
              <>
                <p className="text-sm">
                  <span className="font-semibold">{SYSTEM_LABEL[found.system]}</span> reconnu : <span className="font-mono">{formatDecimal(found.lngLat)}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={show} className={BUTTON}>
                    <Crosshair className="size-4" aria-hidden="true" />
                    Voir sur la carte
                  </button>
                  <button type="button" onClick={goThere} className={BUTTON}>
                    <Navigation className="size-4" aria-hidden="true" />
                    Y aller
                  </button>
                  <button type="button" onClick={() => placeMark(found.lngLat)} className={BUTTON}>
                    <MapPinPlus className="size-4" aria-hidden="true" />
                    Poser un repère
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">Format non reconnu.</p>
            )}
          </div>
        )}
        {target && (
          <button type="button" onClick={() => useCoordsStore.getState().setTarget(null)} className={`${BUTTON} mt-2 w-full`}>
            Retirer le point de la carte
          </button>
        )}
      </PanelSection>
    </Panel>
  );
}
