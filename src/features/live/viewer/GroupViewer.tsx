import { LngLatBounds, Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { MEMBER_COLORS } from '../group/groupStore';
import { fetchGroup, LiveApiError } from '../liveApi';
import { ageText, type LiveSnapshot } from '../liveCore';
import { Message, useMap } from './LiveViewer';

const POLL_MS = 5_000;

interface State {
  snapshots: Record<string, LiveSnapshot | null>;
  fetchedAt: number;
  problem: 'offline' | 'gone' | null;
  loaded: boolean;
}

// Page de suivi d'un groupe (lien #a,b,c) : tous les partages sur une carte, rafraîchie toutes les 5 secondes.
export default function GroupViewer({ ids }: { ids: string[] }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useMap(container, () => {});
  const [state, setState] = useState<State>({ snapshots: {}, fetchedAt: 0, problem: null, loaded: false });
  const [now, setNow] = useState(() => Date.now());
  const framed = useRef(false);
  const key = ids.join(',');

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const snapshots = await fetchGroup(ids, controller.signal);
        setState({ snapshots, fetchedAt: Date.now(), problem: null, loaded: true });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState((s) => ({ ...s, problem: error instanceof LiveApiError && error.status === 404 ? 'gone' : 'offline', loaded: true }));
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const riders = ids.map((id, index) => {
    const snapshot = state.snapshots[id] ?? null;
    return { id, index, snapshot, color: MEMBER_COLORS[index % MEMBER_COLORS.length]!, name: snapshot?.name || `Membre ${index + 1}` };
  });

  useEffect(() => {
    if (!map) return;
    const markers: Marker[] = [];
    const bounds = new LngLatBounds();
    for (const rider of riders) {
      const p = rider.snapshot?.position;
      if (!p || rider.snapshot?.ended) continue;
      const el = document.createElement('div');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', rider.name);
      el.style.cssText = 'display:flex;flex-direction:column;align-items:center;pointer-events:none';
      const dot = document.createElement('span');
      dot.style.cssText = `width:18px;height:18px;border-radius:9999px;background:${rider.color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)`;
      const label = document.createElement('span');
      label.textContent = rider.name;
      label.style.cssText = 'margin-top:2px;padding:1px 6px;border-radius:9999px;background:rgba(20,22,26,.85);color:#fff;font:600 11px system-ui,sans-serif;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis';
      el.append(dot, label);
      markers.push(new Marker({ element: el, anchor: 'top' }).setLngLat([p.lng, p.lat]).addTo(map));
      bounds.extend([p.lng, p.lat]);
    }
    if (!framed.current && !bounds.isEmpty()) {
      framed.current = true;
      map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 0 });
    }
    return () => markers.forEach((m) => m.remove());
    // riders est recalculé à chaque rendu : seules les données reçues comptent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, state.snapshots]);

  if (state.loaded && Object.values(state.snapshots).every((s) => s === null) && state.problem !== 'offline') {
    return <Message title="Ces partages n’existent plus" text="Les liens sont faux, les partages sont terminés ou ils ont expiré. Demandez-en de nouveaux." />;
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-surface text-fg">
      <div className="absolute inset-0">
        <div ref={container} role="application" aria-label="Carte du groupe" className="size-full" />
      </div>
      <section aria-label="Suivi du groupe" className="pointer-events-auto fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-10 max-h-[50dvh] space-y-2 overflow-y-auto rounded-3xl bg-surface/95 p-4 text-fg shadow-xl ring-1 ring-line backdrop-blur md:inset-x-auto md:left-4 md:w-96">
        <h1 className="text-lg font-semibold">Suivi du groupe</h1>
        {!state.loaded && <p role="status" className="text-sm text-muted">Chargement du suivi…</p>}
        {state.problem === 'offline' && (
          <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-danger">
            Connexion perdue : nouvel essai en cours.
          </p>
        )}
        <ul className="space-y-2">
          {riders.map((rider) => {
            const s = rider.snapshot;
            const serverNow = s ? s.now + (now - state.fetchedAt) : 0;
            const age = s && s.updatedAt !== null ? Math.max(0, serverNow - s.updatedAt) : null;
            const late = s && s.returnBy !== null && !s.ended && serverNow > s.returnBy ? Math.floor((serverNow - s.returnBy) / 60_000) : null;
            return (
              <li key={rider.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: rider.color }} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium">{rider.name}</p>
                  <p className={`text-xs ${late !== null ? 'text-danger' : 'text-muted'}`}>
                    {late !== null
                      ? `Retour attendu dépassé de ${late} min`
                      : !state.loaded
                        ? '…'
                        : !s || s.ended
                          ? 'Partage terminé'
                          : age === null
                            ? 'Pas encore de position'
                            : `${ageText(age)}${s.position?.speed != null ? ` · ${Math.round(s.position.speed * 3.6)} km/h` : ''}`}
                  </p>
                </div>
                {s?.position && !s.ended && (
                  <button type="button" onClick={() => map?.flyTo({ center: [s.position!.lng, s.position!.lat], zoom: 15 })} className="min-h-11 shrink-0 rounded-xl bg-surface px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent">
                    Centrer
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
