import { ArrowDown, ArrowUp, Flag, X } from 'lucide-react';
import { PlaceSearch } from '@/features/geocoding/PlaceSearch';
import { fitPoints } from '@/features/map/camera';
import { pointKey } from '@/features/routing/path';
import { useEditorStore } from './editorStore';
import { stepIndexes } from './steps';

const ICON_BUTTON =
  'grid size-11 shrink-0 place-items-center rounded-full bg-surface text-fg ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

// Étapes du parcours (points entre le départ et l'arrivée) : liste ordonnée, ajout par recherche d'adresse (ou en touchant la carte), retrait et changement d'ordre.
export function StepsEditor() {
  const points = useEditorStore((s) => s.points);
  const closed = useEditorStore((s) => s.closed);
  const labels = useEditorStore((s) => s.labels);
  const selected = useEditorStore((s) => s.selected);
  const store = useEditorStore.getState;

  const steps = stepIndexes(points.length, closed);
  const ready = points.length >= 2;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">Étapes</h3>
        {steps.length > 0 && <span className="text-xs text-muted">{steps.length}</span>}
      </div>

      {steps.length > 0 && (
        <ol className="space-y-1.5" aria-label="Étapes du parcours">
          {steps.map((index, i) => {
            const point = points[index];
            const name = labels[pointKey(point)] ?? 'Point posé sur la carte';
            return (
              <li
                key={`${pointKey(point)}-${index}`}
                className={`flex items-center gap-2 rounded-2xl bg-surface-2 py-1.5 pr-1.5 pl-3 ${selected === index ? 'ring-2 ring-accent' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    store().select(index);
                    fitPoints([point], 'left');
                  }}
                  aria-label={`Voir l'étape ${i + 1} sur la carte`}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold text-accent-fg">
                    {i + 1}
                  </span>
                  <span className="min-w-0 truncate text-sm">{name}</span>
                </button>
                <button type="button" aria-label={`Monter l'étape ${i + 1}`} disabled={i === 0} onClick={() => store().moveStep(index, -1)} className={ICON_BUTTON}>
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Descendre l'étape ${i + 1}`} disabled={i === steps.length - 1} onClick={() => store().moveStep(index, 1)} className={ICON_BUTTON}>
                  <ArrowDown className="size-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Retirer l'étape ${i + 1}`} onClick={() => store().removePoint(index)} className={ICON_BUTTON}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {ready ? (
        <PlaceSearch
          ariaLabel="Ajouter une étape"
          placeholder="Ajouter une étape (adresse, lieu)"
          value={null}
          onChoose={({ lngLat, label }) => {
            store().addStep(lngLat, label);
            fitPoints(store().points, 'left');
          }}
          actions={<Flag aria-hidden="true" className="mr-3 size-4 shrink-0 text-muted" />}
        />
      ) : (
        <p className="text-xs text-muted">Choisissez d'abord le départ et l'arrivée : vous pourrez ensuite ajouter des étapes.</p>
      )}
      {ready && <p className="text-xs text-muted">Une étape peut aussi se poser en touchant la carte (option ci-dessous), avec le viseur de la carte, ou par appui long sur le tracé. Un point se déplace en le faisant glisser.</p>}
    </div>
  );
}
