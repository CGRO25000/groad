import { RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { Disclosure } from '@/components/Disclosure';
import { Switch } from '@/components/Switch';
import { DIFFICULTY_LABEL } from '@/features/analysis/types';
import { AddressFields } from '@/features/geocoding/AddressFields';
import { LoopTool } from '@/features/loops/LoopTool';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { avoidSummary } from '@/features/routing/avoid';
import { isMotorized, supportsTerrain, TERRAIN_STEP } from '@/features/routing/profiles';
import { terrainShare } from '@/features/routing/path';
import { ACTIVITY_INFO } from './activities';
import { DifficultyChoice, DifficultyReport } from './DifficultyReport';
import { useEditorStore } from './editorStore';
import { SurfaceBar } from './SurfaceBar';
import { StepsEditor } from './StepsEditor';
import { ACTIVITY_ORDER } from './types';

function routerHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function ConsentCard() {
  const routerUrl = useSettingsStore((s) => s.routerUrl);
  const setRoutingConsent = useSettingsStore((s) => s.setRoutingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm">
      <p>
        L'itinéraire est calculé par un serveur : les coordonnées des points du parcours (et votre position si vous partez de
        « ma position ») sont envoyées à <strong>{routerHost(routerUrl)}</strong>. Aucune autre donnée n'est transmise.
      </p>
      <button
        type="button"
        onClick={() => setRoutingConsent(true)}
        className="min-h-11 w-full rounded-2xl bg-accent px-3 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Autoriser le calcul d'itinéraire
      </button>
    </div>
  );
}

function RoutingStatus() {
  const online = useOnlineStatus();
  const path = useEditorStore((s) => s.path);
  const error = useEditorStore((s) => s.routingError);
  const hasPoints = useEditorStore((s) => s.points.length >= 2);
  if (!hasPoints) return null;

  const share = terrainShare(path.split);
  const incomplete = path.pending + path.failed > 0;

  return (
    <div className="space-y-2">
      {path.pending > 0 &&
        (online ? (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
            Calcul de l'itinéraire…
          </p>
        ) : (
          <p className="text-sm text-danger" role="status">
            Hors connexion : l'itinéraire se calculera au retour du réseau.
          </p>
        ))}

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-2xl bg-surface-2 p-3 text-sm" role="alert">
          <span className="text-danger">{error}</span>
          {path.failed > 0 && (
            <button
              type="button"
              onClick={() => useEditorStore.getState().clearFailed()}
              className="min-h-11 shrink-0 rounded-full bg-surface px-4 font-medium ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent"
            >
              Réessayer
            </button>
          )}
        </div>
      )}

      {path.split && share !== null && (
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">Terrain réel : {Math.round(share * 100)} %</span>
            {incomplete && <span className="text-xs text-muted">tronçons calculés seulement</span>}
          </div>
          <SurfaceBar split={path.split} />
        </div>
      )}
    </div>
  );
}

// Départ et arrivée, véhicule et préférence route / terrain.
export function RouteSettings() {
  const activity = useEditorStore((s) => s.activity);
  const terrain = useEditorStore((s) => s.terrain);
  const difficulty = useEditorStore((s) => s.difficulty);
  const avoid = useEditorStore((s) => s.avoid);
  const consent = useSettingsStore((s) => s.routingConsent);
  const store = useEditorStore.getState;
  const summary = [
    ACTIVITY_INFO[activity].label,
    supportsTerrain(activity) ? `${terrain} % terrain` : null,
    DIFFICULTY_LABEL[difficulty],
    isMotorized(activity) ? avoidSummary(activity === 'moto' ? avoid : { ...avoid, curvy: undefined }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-3">
      <AddressFields />
      <StepsEditor />
      <Disclosure title="Boucle depuis le départ">
        <LoopTool />
      </Disclosure>

      {!consent && <ConsentCard />}

      <Disclosure title="Véhicule et terrain" summary={summary}>
        <div role="radiogroup" aria-label="Véhicule" className="no-scrollbar flex gap-2 overflow-x-auto">
          {ACTIVITY_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={activity === id}
              onClick={() => store().setActivity(id)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                activity === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
              }`}
            >
              {ACTIVITY_INFO[id].label}
            </button>
          ))}
        </div>

        <DifficultyChoice />

        {consent && supportsTerrain(activity) && (
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-muted">Route</span>
              <span className="font-semibold tabular-nums">{terrain} % terrain</span>
              <span className="text-muted">Terrain</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={TERRAIN_STEP}
              value={terrain}
              onChange={(e) => store().setTerrain(Number(e.target.value))}
              aria-label="Préférence terrain"
              aria-valuetext={`${terrain} % terrain`}
              className="h-11 w-full accent-accent"
            />
          </div>
        )}

        {consent && isMotorized(activity) && (
          <div className="space-y-2">
            <Switch checked={avoid.tolls === true} onChange={(tolls) => store().setAvoid({ ...avoid, tolls })} label="Éviter les péages" />
            <Switch checked={avoid.motorways === true} onChange={(motorways) => store().setAvoid({ ...avoid, motorways })} label="Éviter les autoroutes" />
            {activity === 'moto' && <Switch checked={avoid.curvy === true} onChange={(curvy) => store().setAvoid({ ...avoid, curvy })} label="Un maximum de virages" description="Petites routes sinueuses plutôt que grands axes." />}
          </div>
        )}
      </Disclosure>

      {consent && <RoutingStatus />}
      {consent && <DifficultyReport />}
    </div>
  );
}
