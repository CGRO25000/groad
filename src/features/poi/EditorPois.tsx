import { Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SECTION_CARD, SectionTitle } from '@/components/SectionCard';
import { useGpsStore } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { useViewStore } from '@/features/map/viewStore';
import { useEditorStore } from '@/features/routes/editorStore';
import type { LngLat } from '@/lib/geo';
import { PoiFinder, PoiGlyph, PoiKindText, POI_BUTTON } from './PoiFinder';

// Section « Points d'intérêt » du parcours en création : ceux déjà ajoutés, et la recherche de lieux le long du tracé ou autour de soi.
export function EditorPois() {
  const pois = useEditorStore((s) => s.pois);
  const line = useEditorStore((s) => s.path.coords);
  const fix = useGpsStore((s) => s.fix);
  const center = useViewStore((s) => s.center);
  const [searching, setSearching] = useState(false);
  const around = useMemo<LngLat>(() => (fix ? [fix.lng, fix.lat] : center), [fix, center]);

  return (
    <section aria-label="Points d'intérêt" className={`space-y-2 ${SECTION_CARD} max-md:p-2`}>
      <SectionTitle>Points d’intérêt{pois.length > 0 ? ` (${pois.length})` : ''}</SectionTitle>
      {pois.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">Aucun point d’intérêt. Cherchez des stations, points d’eau, belvédères… le long du tracé ou autour de vous.</p>
      ) : (
        <ul className="space-y-1.5">
          {pois.map((poi) => (
            <li key={poi.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-2">
              <button type="button" onClick={() => fitPoints([poi.lngLat], 'left')} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent">
                <PoiGlyph kind={poi.kind} />
                <span className="min-w-0">
                  <PoiKindText kind={poi.kind} name={poi.name} />
                  <span className="block truncate text-sm font-medium">{poi.name}</span>
                  {poi.note && <span className="block truncate text-xs text-muted">{poi.note}</span>}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Retirer ${poi.name}`}
                title="Retirer"
                onClick={() => useEditorStore.getState().removePoi(poi.id)}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-surface focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" aria-pressed={searching} onClick={() => setSearching((v) => !v)} className={`${POI_BUTTON} w-full ${searching ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}>
        <Search className="size-4" aria-hidden="true" />
        Chercher des lieux
      </button>
      {searching && (
        <PoiFinder
          line={line}
          known={pois}
          onAdd={(poi) => useEditorStore.getState().addPoi(poi)}
          onRemove={(id) => useEditorStore.getState().removePoi(id)}
          target={{ editor: true }}
          around={around}
        />
      )}
    </section>
  );
}
