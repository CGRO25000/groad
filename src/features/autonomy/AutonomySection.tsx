import { Fuel, RefreshCw, TriangleAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useGarageStore } from '@/features/garage/garageStore';
import { POI_INFO } from '@/features/poi/poi';
import { addPois } from '@/features/poi/poiActions';
import { locateOnLine, locatePois } from '@/features/poi/poiPosition';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { formatDistance } from '@/lib/format';
import { cumulativeM, haversineM, type LngLat } from '@/lib/geo';
import {
  capacityOf,
  pickVehicle,
  planStops,
  POI_OF,
  rangeM,
  resourceOf,
  stretches,
  tooLong,
  usableRangeM,
  RESERVE_RATIO,
  type Stop,
  type Stretch,
} from './autonomy';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const SEARCH_RADIUS_M = 1000;

interface Candidate extends Stop {
  lngLat: LngLat;
}

const km = (m: number) => `km ${(m / 1000).toFixed(1).replace('.', ',')}`;
const label = (stop: Stop | null, fallback: string) => (stop ? `${stop.name} (${km(stop.alongM)})` : fallback);

function StretchLine({ s }: { s: Stretch }) {
  return (
    <>
      {label(s.from, 'le départ')} → {label(s.to, "l'arrivée")} : {formatDistance(s.lengthM)}
    </>
  );
}

// Autonomie en carburant (véhicules à moteur) ou en eau (à pied, à vélo) : alerte quand deux ravitaillements sont plus éloignés que ce que le plein permet.
export function AutonomySection({ route }: { route: Route }) {
  const vehicles = useGarageStore((s) => s.vehicles);
  const activeId = useGarageStore((s) => s.activeId);
  const online = useOnlineStatus();
  const resource = resourceOf(route.activity);
  const water = resource === 'water';
  const noun = water ? "point d'eau" : 'station';
  const nouns = water ? "points d'eau" : 'stations';
  // Accord : une station (féminin), un point d'eau (masculin).
  const fem = water ? '' : 'e';
  const none = water ? "Aucun point d'eau" : 'Aucune station';

  const [found, setFound] = useState<Candidate[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const line = useMemo(() => routePath(route), [route]);
  const totalM = useMemo(() => cumulativeM(line).at(-1) ?? 0, [line]);
  const vehicle = pickVehicle(vehicles, activeId, route.activity);
  const capacity = capacityOf(vehicle);
  const avgSpeedMs = route.stats.durationS > 0 ? route.stats.distanceM / route.stats.durationS : null;
  const range = capacity ? rangeM(resource, capacity, avgSpeedMs) : null;
  const usable = range === null ? null : usableRangeM(range);

  const known = useMemo(
    () =>
      locatePois(route)
        .filter((p) => p.kind === POI_OF[resource])
        .map((p): Stop => ({ id: p.id, name: p.name, alongM: p.alongM, offM: p.offM })),
    [route, resource],
  );
  const all = useMemo(() => stretches(known, totalM), [known, totalM]);
  const bad = usable === null ? [] : tooLong(all, usable);
  const longest = all.reduce((m, s) => Math.max(m, s.lengthM), 0);

  const candidates = useMemo(
    () => (found ?? []).filter((c) => !route.pois?.some((p) => p.kind === POI_OF[resource] && haversineM(p.lngLat, c.lngLat) < 25)),
    [found, route.pois, resource],
  );
  const plan = useMemo(
    () => (usable === null || found === null ? null : planStops(known, candidates, totalM, usable)),
    [usable, found, known, candidates, totalM],
  );

  const search = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setError(null);
    try {
      const { searchAlong } = await import('@/features/poi/poiSearch');
      const results = await searchAlong(POI_OF[resource], line, SEARCH_RADIUS_M, abort.signal);
      const located = locateOnLine(line, results)
        .filter((r) => r.offM <= SEARCH_RADIUS_M + 50)
        // Un même lieu peut être décrit à la fois par un point et par un bâtiment.
        .filter((f, i, list) => !list.slice(0, i).some((p) => p.name === f.name && haversineM(p.lngLat, f.lngLat) < 60));
      setFound(located.map((r) => ({ id: r.id, name: r.name || POI_INFO[r.kind].label, alongM: r.alongM, offM: r.offM, lngLat: r.lngLat })));
    } catch (e) {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'La recherche a échoué.');
    } finally {
      if (!abort.signal.aborted) setRunning(false);
    }
  };

  if (!capacity || usable === null) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted">
          {capacity
            ? 'Durée du parcours inconnue : impossible de convertir votre réserve d\'eau en distance.'
            : `Indiquez ${water ? "l'eau emportée et sa consommation" : 'le réservoir et la consommation'} de votre véhicule dans le garage : l'application vous prévient alors quand deux ${nouns} sont plus ${water ? 'éloignés' : 'éloignées'} que votre autonomie.`}
        </p>
        {!capacity && (
          <button type="button" onClick={() => useUiStore.getState().togglePanel('garage')} className={`${BUTTON} w-full bg-surface-2`}>
            <Fuel className="size-4" aria-hidden="true" />
            Ouvrir le garage
          </button>
        )}
      </div>
    );
  }

  const worst = bad.reduce<Stretch | null>((w, s) => (w === null || s.lengthM > w.lengthM ? s : w), null);

  return (
    <div className="space-y-3">
      <p className="text-sm">
        {vehicle?.name} : autonomie ≈ {formatDistance(range!)}, soit {formatDistance(usable)} avec {Math.round(RESERVE_RATIO * 100)} % de réserve.
        {water && ' Convertie avec l\'allure moyenne estimée du parcours.'}
      </p>

      {worst ? (
        <div role="alert" className="flex gap-2 rounded-2xl bg-danger/15 p-3 text-sm ring-1 ring-danger">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-semibold">Plus que votre autonomie</div>
            {bad.map((s) => (
              <div key={`${s.fromM}-${s.toM}`}>
                <StretchLine s={s} />
              </div>
            ))}
            <div className="text-xs">
              {known.length === 0 ? `${none} noté${fem} sur ce parcours.` : `${known.length} ${known.length > 1 ? nouns : noun} noté${fem}${known.length > 1 ? 's' : ''}.`} Cherchez-en plus bas, ou prévoyez une réserve.
            </div>
          </div>
        </div>
      ) : (
        <p role="status" className="rounded-2xl bg-surface-2 p-3 text-sm">
          Aucun tronçon ne dépasse votre autonomie : le plus long fait {formatDistance(longest)}
          {known.length === 0 ? ` (sans ${noun}, le parcours se fait sur un seul plein).` : ` entre les ${nouns} noté${fem}s.`}
        </p>
      )}

      <button type="button" onClick={() => void search()} disabled={running} className={`${BUTTON} w-full bg-surface-2 disabled:opacity-50`}>
        <RefreshCw className={`size-4 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
        {running ? 'Recherche…' : `Chercher les ${nouns} à moins de ${formatDistance(SEARCH_RADIUS_M)} du parcours`}
      </button>
      {!online && <p className="text-xs text-muted">Hors ligne : seuls les lieux des zones de carte téléchargées sont disponibles.</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {found !== null && plan && (
        <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-sm">
          <p>
            {found.length === 0
              ? `${none} trouvé${fem} dans les données de la carte le long du parcours.`
              : `${found.length} ${found.length > 1 ? nouns : noun} trouvé${fem}${found.length > 1 ? 's' : ''} le long du parcours.`}
          </p>
          {plan.chosen.length > 0 && (
            <>
              <p className="font-medium">
                {plan.stuck ? 'Arrêts utiles' : `${plan.chosen.length} arrêt${plan.chosen.length > 1 ? 's suffisent' : ' suffit'} à tenir l'autonomie`} :
              </p>
              <ul className="space-y-1">
                {plan.chosen.map((s) => (
                  <li key={s.id} className="text-xs tabular-nums">
                    {km(s.alongM)} · {s.name}
                    {s.offM >= 30 ? ` · à ${formatDistance(s.offM)} du tracé` : ''}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={adding}
                onClick={() => {
                  setAdding(true);
                  void addPois(
                    route.id,
                    plan.chosen.map((c) => {
                      const origin = candidates.find((x) => x.id === c.id)!;
                      return { kind: POI_OF[resource], name: c.name, lngLat: origin.lngLat };
                    }),
                  ).finally(() => setAdding(false));
                }}
                className={`${BUTTON} w-full bg-accent text-accent-fg disabled:opacity-50`}
              >
                Ajouter {plan.chosen.length > 1 ? `ces ${plan.chosen.length} arrêts` : 'cet arrêt'} au parcours
              </button>
            </>
          )}
          {plan.stuck && (
            <p role="alert" className="text-danger">
              Même avec tous les {nouns} trouvé{fem}s, ce tronçon dépasse l'autonomie : <StretchLine s={plan.stuck} />. Prévoyez un
              jerrican ou une réserve supplémentaire, ou un autre itinéraire.
            </p>
          )}
          {plan.chosen.length === 0 && !plan.stuck && found.length > 0 && <p>Aucun arrêt supplémentaire n'est nécessaire.</p>}
        </div>
      )}

      <p className="text-xs text-muted">
        Les lieux viennent d'OpenStreetMap et peuvent être fermés, sans le bon carburant ou à sec. Hors piste, la consommation réelle dépasse souvent celle de la route : ajustez-la dans le garage.
      </p>
    </div>
  );
}
