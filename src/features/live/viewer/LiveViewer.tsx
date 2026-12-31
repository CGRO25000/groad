import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { AttributionControl, Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { Bell, BellRing, Crosshair, ExternalLink, Flag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDistance, formatDuration, formatSpeedKmh } from '@/lib/format';
import { cardinal, type LngLat } from '@/lib/geo';
import { ageText, idFromHash, type LivePosition, type LiveSnapshot } from '../liveCore';
import { OFF_ROUTE_M, TripTracker, type TripProgress } from '../tripProgress';
import { alertPermission, armAlert, fireAlert } from './arrivalAlert';
import { useLiveSnapshot } from './useLiveSnapshot';

setWorkerUrl(workerUrl);

const ROUTE_COLOR = '#ea580c';
const TRAIL_COLOR = '#2563eb';
// Au-delà de cet âge, la position n'est plus « en direct » : signal perdu, téléphone éteint ou en veille.
const STALE_MS = 2 * 60_000;
const MAX_TRAIL = 2000;

const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
const line = (coords: LngLat[]): FeatureCollection => ({ type: 'FeatureCollection', features: coords.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] : [] });
const dot = (p: LivePosition | null): FeatureCollection => ({ type: 'FeatureCollection', features: p ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }] : [] });

export function useMap(container: React.RefObject<HTMLDivElement | null>, onUserMove: () => void) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const moved = useRef(onUserMove);
  moved.current = onUserMove;

  useEffect(() => {
    if (!container.current) return;
    const instance = new MapLibreMap({
      container: container.current,
      attributionControl: false,
      center: [8.2, 46.8],
      zoom: 5,
      style: {
        version: 8,
        sources: {
          osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors' },
          route: { type: 'geojson', data: empty },
          trail: { type: 'geojson', data: empty },
          pos: { type: 'geojson', data: empty },
        },
        layers: [
          { id: 'osm', type: 'raster', source: 'osm' },
          { id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 } },
          { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE_COLOR, 'line-width': 4.5 } },
          { id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': TRAIL_COLOR, 'line-width': 4, 'line-opacity': 0.85 } },
          { id: 'pos-halo', type: 'circle', source: 'pos', paint: { 'circle-radius': 18, 'circle-color': TRAIL_COLOR, 'circle-opacity': 0.25 } },
          { id: 'pos', type: 'circle', source: 'pos', paint: { 'circle-radius': 9, 'circle-color': TRAIL_COLOR, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } },
        ],
      },
    });
    instance.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    // Seul un geste de l'utilisateur interrompt le suivi : les déplacements de caméra faits par la page n'ont pas d'événement d'origine.
    instance.on('dragstart', (e) => {
      if (e.originalEvent) moved.current();
    });
    instance.on('zoomstart', (e) => {
      if (e.originalEvent) moved.current();
    });
    instance.once('load', () => setMap(instance));
    return () => {
      setMap(null);
      instance.remove();
    };
  }, [container]);

  return map;
}

const clockOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// La fiche d'information cache une partie de la carte (le bas sur téléphone, le côté gauche sur grand écran) : le point suivi se centre dans ce qui reste visible.
export function cameraPadding(card: HTMLElement | null): { top: number; right: number; bottom: number; left: number } {
  if (!card) return { top: 0, right: 0, bottom: 0, left: 0 };
  return window.innerWidth >= 768 ? { top: 0, right: 0, bottom: 0, left: card.offsetWidth + 32 } : { top: 0, right: 0, bottom: card.offsetHeight + 16, left: 0 };
}

// Heure de retour annoncée par la personne suivie : un retard reste visible même si son téléphone n'envoie plus rien.
function ReturnNote({ returnBy, nowMs, ageMs }: { returnBy: number; nowMs: number; ageMs: number | null }) {
  const lateMin = Math.floor((nowMs - returnBy) / 60_000);
  if (lateMin < 0) {
    return (
      <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
        Retour annoncé à {clockOf(returnBy)}.
      </p>
    );
  }
  const silent = ageMs === null || ageMs > 10 * 60_000;
  return (
    <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-danger">
      Retour annoncé à {clockOf(returnBy)} : heure dépassée de {lateMin} min.
      {silent && ' Plus de nouvelles récentes : essayez de l’appeler, puis alertez les secours (112) si besoin.'}
    </p>
  );
}

export function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-surface p-6 text-center text-fg">
      <div className="max-w-sm space-y-3">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted">{text}</p>
        <a href={import.meta.env.BASE_URL} className="inline-flex min-h-11 items-center rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">
          Découvrir Groad
        </a>
      </div>
    </div>
  );
}

// Avancement sur le parcours partagé : heure d'arrivée estimée, distance restante, barre de progression.
function TripBlock({ progress, etaS, snapshotNow, nowMs, usable }: { progress: TripProgress; etaS: number | null; snapshotNow: number; nowMs: number; usable: boolean }) {
  const ratio = progress.totalM > 0 ? Math.min(1, progress.doneM / progress.totalM) : 0;
  const percent = Math.round(ratio * 100);
  const arrivalMs = etaS !== null && usable ? snapshotNow + etaS * 1000 : null;
  return (
    <div role="group" aria-label="Avancement du trajet" className="space-y-2 rounded-2xl bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] tracking-wide text-muted uppercase">Arrivée estimée</p>
          <p className="text-xl leading-6 font-semibold tabular-nums">
            {arrivalMs === null ? '—' : clockOf(arrivalMs)}
            {arrivalMs !== null && <span className="ml-2 text-sm font-medium text-muted">dans {formatDuration(Math.max(0, (arrivalMs - nowMs) / 1000))}</span>}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] tracking-wide text-muted uppercase">Restant</p>
          <p className="text-xl leading-6 font-semibold tabular-nums">{formatDistance(progress.remainingM)}</p>
        </div>
      </div>
      <div role="progressbar" aria-label="Avancement du trajet" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted">
        {formatDistance(progress.doneM)} parcourus sur {formatDistance(progress.totalM)} ({percent} %)
      </p>
      {progress.offRouteM > OFF_ROUTE_M && <p className="text-xs">À {formatDistance(progress.offRouteM)} du parcours prévu : l’avancement est indicatif.</p>}
    </div>
  );
}

type Finish = 'arrived' | 'ended' | null;

interface CardProps {
  snapshot: LiveSnapshot;
  ageMs: number | null;
  nowMs: number;
  problem: 'gone' | 'offline' | null;
  following: boolean;
  onRecenter: () => void;
  progress: TripProgress | null;
  etaS: number | null;
  finish: Finish;
  armed: boolean;
  onArm: () => void;
  cardRef: React.RefObject<HTMLElement | null>;
}

function Card({ snapshot, ageMs, nowMs, problem, following, onRecenter, progress, etaS, finish, armed, onArm, cardRef }: CardProps) {
  const p = snapshot.position;
  const stale = ageMs !== null && ageMs > STALE_MS && !snapshot.ended;
  const subtitle = snapshot.ended
    ? finish === 'arrived'
      ? 'Arrivé à destination : le partage est terminé.'
      : 'Le partage est terminé.'
    : finish === 'arrived'
      ? 'Arrivé à destination.'
      : p && ageMs !== null
        ? `Position mise à jour ${ageText(ageMs)}${p.accuracy > 0 ? ` · ±${Math.round(p.accuracy)} m` : ''}`
        : 'En attente de la première position…';
  return (
    <section ref={cardRef} aria-label="Suivi en direct" className="pointer-events-auto fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-10 max-h-[calc(100dvh-var(--safe-top)-1.5rem)] space-y-2 overflow-y-auto rounded-3xl bg-surface/95 p-4 text-fg shadow-xl ring-1 ring-line backdrop-blur md:inset-x-auto md:left-4 md:w-96">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${snapshot.ended || stale || finish ? 'bg-muted' : 'animate-pulse bg-emerald-400'}`} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg leading-6 font-semibold break-words">{snapshot.name || 'Suivi en direct'}</h1>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
      </div>
      {finish && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-accent px-3 py-2.5 text-base font-semibold text-accent-fg">
          <Flag className="size-5 shrink-0" aria-hidden="true" />
          {finish === 'arrived' ? 'Arrivé à destination' : 'Trajet terminé'}
        </p>
      )}
      {progress && !snapshot.ended && finish === null && <TripBlock progress={progress} etaS={etaS} snapshotNow={snapshot.now} nowMs={nowMs} usable={!stale} />}
      {p && !snapshot.ended && (
        <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-sm">
          <div>
            <dt className="text-[11px] tracking-wide text-muted uppercase">Vitesse</dt>
            <dd className="font-semibold tabular-nums">{p.speed === null ? '—' : `${formatSpeedKmh(p.speed)} km/h`}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-wide text-muted uppercase">Cap</dt>
            <dd className="font-semibold tabular-nums">{p.heading === null ? '—' : `${Math.round(p.heading)}° ${cardinal(p.heading)}`}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-wide text-muted uppercase">En route</dt>
            <dd className="font-semibold tabular-nums">{formatDuration(Math.max(0, (nowMs - snapshot.startedAt) / 1000))}</dd>
          </div>
        </dl>
      )}
      {stale && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Pas de nouvelle position depuis {ageText(ageMs!).replace('il y a ', '')} : signal perdu, ou téléphone en veille ou éteint.
        </p>
      )}
      {snapshot.returnBy !== null && !snapshot.ended && <ReturnNote returnBy={snapshot.returnBy} nowMs={nowMs} ageMs={ageMs} />}
      {problem === 'offline' && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-danger">
          Connexion perdue : nouvel essai en cours.
        </p>
      )}
      {problem === 'gone' && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Ce partage a pris fin.
        </p>
      )}
      {!snapshot.ended && !finish && (
        <div className="space-y-1">
          <button
            type="button"
            aria-pressed={armed}
            onClick={onArm}
            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${armed ? 'bg-surface-2 text-fg' : 'bg-accent text-accent-fg'}`}
          >
            {armed ? <BellRing className="size-4" aria-hidden="true" /> : <Bell className="size-4" aria-hidden="true" />}
            {armed ? 'Alerte d’arrivée activée' : 'Me prévenir à l’arrivée'}
          </button>
          {armed && (
            <p className="text-xs text-muted">
              {alertPermission() === 'granted' ? 'Une notification vous prévient à la fin du trajet.' : 'Un signal sonore et une vibration vous préviennent à la fin du trajet.'} Gardez cette page ouverte : une fois fermée, le navigateur ne peut plus vous avertir.
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {p && !following && !snapshot.ended && (
          <button type="button" onClick={onRecenter} className="flex min-h-11 items-center gap-2 rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <Crosshair className="size-4" aria-hidden="true" />
            Recentrer
          </button>
        )}
        {p && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Ouvrir dans OpenStreetMap
          </a>
        )}
      </div>
    </section>
  );
}

// Page de suivi : la position d'une personne sur une carte, rafraîchie toutes les 5 secondes. Aucune connexion ni installation.
export default function LiveViewer() {
  const id = useMemo(() => idFromHash(location.hash), []);
  const { snapshot, fetchedAt, problem, loaded } = useLiveSnapshot(id);
  const container = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const map = useMap(container, () => setFollowing(false));
  const trail = useRef<LngLat[]>([]);
  const framed = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const tracker = useRef(new TripTracker());
  const alerted = useRef<Finish>(null);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const position = snapshot?.position ?? null;
  const route = snapshot?.route ?? null;
  const ended = snapshot?.ended === true;

  // Le tracé et la position disparaissent à la fin du partage : le suiveur garde en mémoire ce qu'il a vu pour dire « arrivé ».
  const trip = useMemo(() => {
    tracker.current.update(route, ended ? null : position);
    return { progress: tracker.current.progress, arrived: tracker.current.arrived, etaS: tracker.current.etaS() };
  }, [route, position, ended]);
  const finish: Finish = trip.arrived ? 'arrived' : ended ? 'ended' : null;

  useEffect(() => {
    if (!finish || alerted.current === finish) return;
    alerted.current = finish;
    const name = snapshot?.name || 'Suivi en direct';
    const title = finish === 'arrived' ? 'Arrivé à destination' : 'Trajet terminé';
    document.title = `${title} · ${name}`;
    if (armedRef.current) void fireAlert(title, name);
  }, [finish, snapshot?.name]);

  const arm = () => {
    if (armedRef.current) return;
    armedRef.current = true;
    setArmed(true);
    void armAlert();
  };

  useEffect(() => {
    if (!map) return;
    (map.getSource('route') as GeoJSONSource).setData(line(route ?? []));
    if (route && !framed.current && !position) {
      framed.current = true;
      const lngs = route.map((c) => c[0]);
      const lats = route.map((c) => c[1]);
      const pad = cameraPadding(cardRef.current);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 60 + pad.top, right: 60 + pad.right, bottom: 60 + pad.bottom, left: 60 + pad.left }, duration: 0 });
    }
  }, [map, route, position]);

  useEffect(() => {
    if (!map) return;
    const shown = ended ? null : position;
    if (shown) {
      const last = trail.current[trail.current.length - 1];
      if (!last || last[0] !== shown.lng || last[1] !== shown.lat) trail.current = [...trail.current, [shown.lng, shown.lat] as LngLat].slice(-MAX_TRAIL);
    }
    (map.getSource('trail') as GeoJSONSource).setData(line(trail.current));
    (map.getSource('pos') as GeoJSONSource).setData(dot(shown));
    if (shown && following) {
      const padding = cameraPadding(cardRef.current);
      if (!framed.current || map.getZoom() < 12) {
        framed.current = true;
        map.jumpTo({ center: [shown.lng, shown.lat], zoom: 15, padding });
      } else map.easeTo({ center: [shown.lng, shown.lat], duration: 800, padding });
    }
  }, [map, position, ended, following]);

  if (!id) return <Message title="Lien de suivi invalide" text="Ce lien est incomplet. Demandez-en un nouveau à la personne que vous suivez." />;

  const ageMs = snapshot && snapshot.updatedAt !== null ? snapshot.now - snapshot.updatedAt + (now - fetchedAt) : null;
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-surface text-fg">
      <div className="absolute inset-0">
        <div ref={container} role="application" aria-label="Carte de la position suivie" className="size-full" />
      </div>
      {loaded && !snapshot ? (
        <Message
          title={problem === 'gone' ? 'Ce partage n’existe plus' : 'Service injoignable'}
          text={problem === 'gone' ? 'Le lien est faux, le partage est terminé ou il a expiré. Demandez-en un nouveau à la personne que vous suivez.' : 'Le service de suivi ne répond pas pour le moment. Réessayez dans un instant.'}
        />
      ) : snapshot ? (
        <Card
          snapshot={snapshot}
          ageMs={ageMs}
          nowMs={snapshot.now + (now - fetchedAt)}
          problem={problem}
          following={following}
          onRecenter={() => setFollowing(true)}
          progress={trip.progress}
          etaS={trip.etaS}
          finish={finish}
          armed={armed}
          onArm={arm}
          cardRef={cardRef}
        />
      ) : (
        <p role="status" className="fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-10 rounded-3xl bg-surface/95 p-4 text-sm shadow-xl ring-1 ring-line md:inset-x-auto md:left-4 md:w-96">
          Chargement du suivi…
        </p>
      )}
    </div>
  );
}
