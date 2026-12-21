import { MapPinPlus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useSheetHeight } from '@/app/useSheetHeight';
import { useDisplayStore } from '@/features/display/displayStore';
import { fitPoints } from '@/features/map/camera';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { useEditorStore } from '@/features/routes/editorStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { formatDistance } from '@/lib/format';
import { haversineM, type LngLat } from '@/lib/geo';
import { POI_INFO, POI_KINDS, type PoiKind } from './poi';
import { addPoi, removePoi } from './poiActions';
import { PoiFinder, PoiGlyph, PoiKindText, POI_BUTTON as BUTTON } from './PoiFinder';
import { usePoiMapStore } from './poiMapStore';
import { locatePois } from './poiPosition';
import { usePoiStore } from './poiStore';

// Points d'intérêt d'un parcours : liste, ajout sur la carte et recherche le long du trajet.
export function PoiSection({ route }: { route: Route }) {
  const located = useMemo(() => locatePois(route), [route]);
  const line = useMemo(() => routePath(route), [route]);
  const [searching, setSearching] = useState(false);

  const place = () => {
    useDisplayStore.getState().show('route', route.id);
    useUiStore.getState().closePanel();
    usePoiStore.getState().startPlacing(route.id);
  };

  return (
    <div className="space-y-3">
      {located.length > 0 && (
        <ul className="space-y-1.5">
          {located.map((poi) => (
            <li key={poi.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-2">
              <button
                type="button"
                onClick={() => fitPoints([poi.lngLat])}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
              >
                <PoiGlyph kind={poi.kind} />
                <span className="min-w-0">
                  <PoiKindText kind={poi.kind} name={poi.name} />
                  <span className="block truncate text-sm font-medium">{poi.name}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    km {(poi.alongM / 1000).toFixed(1)}
                    {poi.offM >= 30 && ` · à ${formatDistance(poi.offM)} du tracé`}
                    {poi.near && poi.offM < 30 ? ` · ${poi.near}` : ''}
                  </span>
                  {poi.note && <span className="block truncate text-xs text-muted">{poi.note}</span>}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Supprimer ${poi.name}`}
                title="Supprimer"
                onClick={() => void removePoi(route.id, poi.id)}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={place} className={`${BUTTON} flex-1 bg-surface-2`}>
          <MapPinPlus className="size-4" aria-hidden="true" />
          Sur la carte
        </button>
        <button type="button" aria-pressed={searching} onClick={() => setSearching((v) => !v)} className={`${BUTTON} flex-1 ${searching ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}>
          <Search className="size-4" aria-hidden="true" />
          Chercher
        </button>
      </div>
      {searching && (
        <PoiFinder
          line={line}
          known={route.pois ?? []}
          onAdd={(poi) => void addPoi(route.id, poi)}
          onRemove={(id) => void removePoi(route.id, id)}
          target={{ routeId: route.id }}
        />
      )}
    </div>
  );
}

// Rappel des lieux trouvés qui restent sur la carte une fois le panneau fermé, avec de quoi les effacer.
export function PoiResultsBar() {
  const count = usePoiMapStore((s) => s.results.length);
  const kind = usePoiMapStore((s) => s.results[0]?.kind);
  if (count === 0 || !kind) return null;
  return (
    <section aria-label="Résultats de la recherche" role="status" className="pointer-events-auto flex w-full items-center gap-3 rounded-3xl bg-surface/95 px-3 py-2 text-fg shadow-lg ring-1 ring-line backdrop-blur">
      <PoiGlyph kind={kind} />
      <div className="min-w-0 flex-1 truncate text-sm font-medium">
        {count} lieu{count > 1 ? 'x' : ''}
      </div>
      <button type="button" onClick={() => usePoiMapStore.getState().setResults([], null)} className={`${BUTTON} shrink-0 bg-surface-2`}>
        Effacer
      </button>
    </section>
  );
}

interface Nearby {
  id: string;
  kind: PoiKind;
  name: string;
  distanceM: number;
}

// Invite affichée pendant que l'on choisit l'emplacement sur la carte.
export function PoiPlacementBanner() {
  const placing = usePoiStore((s) => s.placingFor !== null);
  if (!placing) return null;
  return (
    <section
      aria-label="Pose d'un point d'intérêt"
      role="status"
      className="pointer-events-auto flex w-full items-center gap-3 rounded-3xl bg-surface/95 px-4 py-3 text-fg shadow-lg ring-1 ring-line backdrop-blur"
    >
      <MapPinPlus className="size-6 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm font-medium">Touchez la carte.</div>
      <button type="button" onClick={() => usePoiStore.getState().cancel()} className={`${BUTTON} bg-surface-2`}>
        Annuler
      </button>
    </section>
  );
}

// Fiche du lieu touché sur la carte : un résultat de recherche (ajouter au parcours, ou le retirer s'il y est déjà) ou un point d'intérêt du parcours (le retirer).
export function PoiCard() {
  const focus = usePoiMapStore((s) => s.focus);
  const target = usePoiMapStore((s) => s.target);
  const result = usePoiMapStore((s) => {
    const f = s.focus;
    return f?.origin === 'result' ? s.results.find((r) => r.id === f.id) : undefined;
  });
  // Points d'intérêt déjà présents sur le parcours ciblé, lus en direct (la fiche peut rester ouverte après la fermeture du panneau).
  const savedPois = useRoutesStore((s) => (target && 'routeId' in target ? s.routes.find((r) => r.id === target.routeId)?.pois : undefined));
  const editorPois = useEditorStore((s) => s.pois);
  const editorOpen = useEditorStore((s) => s.active);
  if (!focus) return null;

  const close = () => usePoiMapStore.getState().setFocus(null);
  let name: string;
  let kind: PoiKind;
  let note: string | undefined;
  let action: { label: string; hint: string; run: () => void; tone: 'add' | 'remove' } | null = null;

  if (focus.origin === 'saved') {
    const { poi, routeId } = focus;
    name = poi.name;
    kind = poi.kind;
    note = poi.note;
    action = {
      label: 'Retirer',
      hint: 'Retirer ce point du parcours',
      tone: 'remove',
      run: () => {
        if (routeId) void removePoi(routeId, poi.id);
        else useEditorStore.getState().removePoi(poi.id);
        close();
      },
    };
  } else {
    if (!result) return null;
    name = result.name;
    kind = result.kind;
    const canEdit = target !== null && ('routeId' in target ? true : editorOpen);
    const existing = (target && 'routeId' in target ? savedPois : editorPois)?.find((p) => haversineM(p.lngLat, result.lngLat) < 25);
    if (canEdit && target && existing) {
      action = {
        label: 'Retirer',
        hint: 'Retirer ce lieu du parcours',
        tone: 'remove',
        run: () => ('routeId' in target ? void removePoi(target.routeId, existing.id) : useEditorStore.getState().removePoi(existing.id)),
      };
    } else if (canEdit && target) {
      const poi = { kind: result.kind, name: result.name, lngLat: result.lngLat };
      action = { label: 'Ajouter', hint: 'Ajouter ce lieu au parcours', tone: 'add', run: () => ('routeId' in target ? void addPoi(target.routeId, poi) : useEditorStore.getState().addPoi(poi)) };
    }
  }

  return (
    <section aria-label="Lieu" className="pointer-events-auto flex w-full flex-col gap-2 rounded-3xl bg-surface/95 px-3 py-2.5 text-fg shadow-lg ring-1 ring-line backdrop-blur">
      <div className="flex items-center gap-3">
        <PoiGlyph kind={kind} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold">{name}</div>
          <div className="truncate text-xs text-muted">{POI_INFO[kind].label}</div>
          {note && <div className="text-xs break-words text-muted">{note}</div>}
        </div>
        <button type="button" aria-label="Fermer" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </div>
      {action && (
        <button type="button" aria-label={action.hint} onClick={action.run} className={`${BUTTON} w-full font-semibold ${action.tone === 'add' ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}>
          {action.tone === 'remove' && <Trash2 className="size-4" aria-hidden="true" />}
          {action.label}
        </button>
      )}
    </section>
  );
}

// Fiche du point en cours de pose : catégorie, nom, note, et ce qui se trouve le plus près d'après la carte.
export function PoiEditor() {
  const draft = usePoiStore((s) => s.draft);
  if (!draft) return null;
  return <PoiForm key={`${draft.lngLat[0]},${draft.lngLat[1]}`} routeId={draft.routeId} at={draft.lngLat} />;
}

function PoiForm({ routeId, at }: { routeId: string; at: LngLat }) {
  const ref = useRef<HTMLElement>(null);
  useSheetHeight(ref);
  const online = useOnlineStatus();
  const [kind, setKind] = useState<PoiKind>('visit');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [nearby, setNearby] = useState<Nearby[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    setSearching(true);
    setError(null);
    void import('./poiSearch')
      .then(({ searchNear }) => searchNear(at, 500, abort.signal))
      .then((list) => setNearby(list.slice(0, 5)))
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'La recherche a échoué.');
      })
      .finally(() => {
        if (!abort.signal.aborted) setSearching(false);
      });
    return () => abort.abort();
  }, [at]);

  const closest = nearby?.[0];
  const label = name.trim() || POI_INFO[kind].label;

  const save = async () => {
    const ok = await addPoi(routeId, {
      kind,
      name: label,
      lngLat: at,
      note: note.trim() || undefined,
      near: closest ? `${closest.name}, à ${formatDistance(closest.distanceM)}` : undefined,
    });
    if (ok) usePoiStore.getState().cancel();
  };

  return (
    <section
      ref={ref}
      aria-label="Nouveau point d'intérêt"
      className="animate-sheet fixed inset-x-0 bottom-0 z-30 flex max-h-[70dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:max-h-none md:w-96 md:rounded-3xl"
    >
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <h2 className="text-lg font-semibold">Point d'intérêt</h2>
        <button
          type="button"
          aria-label="Annuler"
          onClick={() => usePoiStore.getState().cancel()}
          className="grid size-11 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-2">
        <div role="radiogroup" aria-label="Catégorie" className="flex flex-wrap gap-2">
          {POI_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`${BUTTON} ${kind === k ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
            >
              {POI_INFO[k].glyph} {POI_INFO[k].label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={name}
          maxLength={80}
          placeholder={POI_INFO[kind].label}
          aria-label="Nom du point d'intérêt"
          onChange={(e) => setName(e.target.value)}
          className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
        />
        <input
          type="text"
          value={note}
          maxLength={300}
          placeholder="Note"
          aria-label="Note"
          onChange={(e) => setNote(e.target.value)}
          className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
        />

        <div className="space-y-2">
          <div className="text-sm font-medium">Le plus près d'ici</div>
          {!online && <p className="text-xs text-muted">Hors ligne : seuls les lieux des zones de carte téléchargées sont disponibles.</p>}
          {searching && (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
              Recherche…
            </p>
          )}
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          {nearby && nearby.length === 0 && <p className="text-sm text-muted">Rien à moins de 500 m.</p>}
          {nearby && nearby.length > 0 && (
            <ul className="space-y-1.5">
              {nearby.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setKind(n.kind);
                      setName(n.name);
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-2xl bg-surface-2 p-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <PoiGlyph kind={n.kind} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{n.name}</span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">{formatDistance(n.distanceM)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <footer className="shrink-0 px-4 pt-1 pb-[calc(var(--safe-bottom)+0.75rem)]">
        <button type="button" onClick={() => void save()} className={`${BUTTON} min-h-[calc(var(--btn)*0.95)] w-full bg-accent text-base font-semibold text-accent-fg`}>
          Ajouter au parcours
        </button>
      </footer>
    </section>
  );
}
