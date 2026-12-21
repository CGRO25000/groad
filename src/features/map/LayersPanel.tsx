import { Map as MapIcon, Mountain, Route, Satellite, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Panel, PanelSection } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { BASE_IDS, BASE_META, OVERLAY_IDS, OVERLAY_META, RESTRICTED_LABEL, RESTRICTED_MODES, type BaseId } from './catalog';
import { Legend } from './Legend';
import { useLayersStore } from './layersStore';

const BASE_ICONS: Record<BaseId, LucideIcon> = {
  vector: Route,
  osm: MapIcon,
  topo: Mountain,
  satellite: Satellite,
};

export default function LayersPanel() {
  const base = useLayersStore((s) => s.base);
  const overlays = useLayersStore((s) => s.overlays);
  const setBase = useLayersStore((s) => s.setBase);
  const toggleOverlay = useLayersStore((s) => s.toggleOverlay);
  const restrictedMode = useLayersStore((s) => s.restrictedMode);
  const setRestrictedMode = useLayersStore((s) => s.setRestrictedMode);

  return (
    <Panel title="Couches cartographiques">
      <PanelSection title="Fond de carte">
        <div role="radiogroup" aria-label="Fond de carte" className="grid grid-cols-2 gap-2">
          {BASE_IDS.map((id) => {
            const Icon = BASE_ICONS[id];
            const meta = BASE_META[id];
            const selected = base === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setBase(id)}
                className={`flex flex-col items-start gap-1 rounded-2xl p-3 text-left ring-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  selected ? 'bg-surface-2 ring-accent' : 'bg-surface-2 ring-transparent hover:ring-line'
                }`}
              >
                <Icon className={`size-6 ${selected ? 'text-accent' : 'text-muted'}`} />
                <span className="font-medium">{meta.label}</span>
                {meta.note && <span className="text-xs text-muted italic">{meta.note}</span>}
              </button>
            );
          })}
        </div>
      </PanelSection>

      <PanelSection title="Superpositions">
        <div className="space-y-2">
          {OVERLAY_IDS.map((id) => (
            <div key={id} className="space-y-2">
              <Switch
                checked={overlays[id]}
                onChange={() => toggleOverlay(id)}
                label={OVERLAY_META[id].label}
                description={id === 'restricted' ? OVERLAY_META[id].description : undefined}
              />
              {id === 'restricted' && overlays.restricted && (
                <div className="space-y-2 rounded-2xl bg-surface-2 p-3">
                  <div role="radiogroup" aria-label="Accès restreint pour" className="grid grid-cols-3 gap-2">
                    {RESTRICTED_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={restrictedMode === mode}
                        onClick={() => setRestrictedMode(mode)}
                        className={`min-h-11 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                          restrictedMode === mode ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'
                        }`}
                      >
                        {RESTRICTED_LABEL[mode]}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted">
                    {restrictedMode === 'motor'
                      ? 'Pistes et routes notées access=no ou private dans OpenStreetMap.'
                      : `Voies notées access=no ou private, ou interdites aux ${restrictedMode === 'bike' ? 'vélos' : 'piétons'} dans OpenStreetMap.`}{' '}
                    Les interdictions notées autrement (motor_vehicle, ayants droit, saisonnières) et les arrêtés locaux n'y figurent pas : une voie absente de cette couche n'est pas forcément ouverte. Aucune source officielle n'est intégrée.
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </PanelSection>

      <PanelSection title="Légende">
        <Legend />
      </PanelSection>

      <div className="flex gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <p>Un chemin visible n'est pas forcément ouvert aux véhicules motorisés : respectez la signalisation.</p>
      </div>
    </Panel>
  );
}
