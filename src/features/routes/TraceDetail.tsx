import { ArrowLeft, Map as MapIcon, Pencil, Play, RefreshCw, Rotate3d, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { SECTION_CARD, SectionTitle } from '@/components/SectionCard';
import { OVERPASS_HOST } from '@/features/analysis/endpoint';
import { EventList, RatingBadge } from '@/features/analysis/EventList';
import { useEventsStore } from '@/features/analysis/eventsStore';
import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { DIFFICULTY_LABEL, KIND_INFO, type Rating, type TraceEvent } from '@/features/analysis/types';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import { startFlyover } from '@/features/flyover/flyoverController';
import { routeFlyTarget, trackFlyTarget } from '@/features/flyover/flyoverTarget';
import { useMarksStore } from '@/features/marks/marksStore';
import { identityOf } from '@/features/identity/identity';
import { TraceBadge } from '@/features/identity/TraceBadge';
import { ExportSection } from '@/features/exchange/ExportSection';
import type { Shared } from '@/features/exchange/groadFile';
import { PoiSection } from '@/features/poi/PoiPanels';
import { AutonomySection } from '@/features/autonomy/AutonomySection';
import { WeatherSection } from '@/features/weather/WeatherSection';
import { FeedbackCard } from '@/features/calibration/FeedbackCard';
import { useMapStore } from '@/features/map/mapStore';
import { useDurationFactor } from '@/features/calibration/useCalibration';
import { OfflineSection } from '@/features/offline/OfflineSection';
import { PhotosSection } from '@/features/photos/PhotosSection';
import { RoadbookSection } from '@/features/roadbook/RoadbookSection';
import { startNavigation } from '@/features/navigation/navController';
import { showTrack } from '@/features/recording/recorder';
import { useTracksStore } from '@/features/recording/tracksStore';
import type { Track } from '@/features/recording/types';
import { routePath, routeSplit } from '@/features/routing/path';
import { isMotorized } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { cumulativeM, type LngLat } from '@/lib/geo';
import { formatDate, formatDistance, formatDuration, formatElevation, formatSpeedKmh } from '@/lib/format';
import { ACTIVITY_INFO } from './activities';
import { ElevationProfile } from './ElevationProfile';
import { curviness } from './curves';
import { densify } from './geometry';
import { NotesField } from './NotesField';
import { editRoute, showRoute } from './routeActions';
import { useRoutesStore } from './routesStore';
import { SurfaceBar } from './SurfaceBar';
import { smooth } from './stats';
import type { Route } from './types';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-base leading-5 font-semibold tabular-nums break-words">{value}</div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={`space-y-2 ${SECTION_CARD}`}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>{title}</SectionTitle>
        {aside}
      </div>
      {children}
    </section>
  );
}

interface Series {
  dist: number[];
  ele: number[];
  coords: LngLat[];
}

const MAX_SERIES = 400;

// Altitudes GPS d'une trace, rééchantillonnées pour le graphique ; null sans altitudes fiables.
function trackSeries(track: Track): Series | null {
  const coords = track.points.map((p): LngLat => [p[0], p[1]]);
  const known = track.points.filter((p) => p[2] !== null).length;
  if (known < 2 || known < track.points.length / 2) return null;

  const cum = cumulativeM(coords);
  let last = track.points.find((p) => p[2] !== null)![2]!;
  const ele = smooth(track.points.map((p) => (last = p[2] ?? last)), 2);
  const stride = Math.max(1, Math.ceil(coords.length / MAX_SERIES));
  const keep = coords.map((_, i) => i).filter((i) => i % stride === 0 || i === coords.length - 1);
  return { dist: keep.map((i) => cum[i]), ele: keep.map((i) => ele[i]), coords: keep.map((i) => coords[i]) };
}

function routeSeries(route: Route): Series | null {
  if (!route.profile || route.profile.ele.length < 3) return null;
  const dense = densify(routePath(route), route.profile.stepM);
  const ele = smooth(route.profile.ele);
  const n = Math.min(dense.dist.length, ele.length);
  return { dist: dense.dist.slice(0, n), ele: ele.slice(0, n), coords: dense.coords.slice(0, n) };
}

// Analyse d'une trace avec OpenStreetMap, à la demande et avec l'accord de l'utilisateur.
function TrackAnalysisControl({ track }: { track: Track }) {
  const online = useOnlineStatus();
  const consent = useSettingsStore((s) => s.osmConsent);
  const setConsent = useSettingsStore((s) => s.setOsmConsent);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setError(null);
    try {
      const { analyzeTrack } = await import('@/features/analysis/overpass');
      const analysis = await analyzeTrack(track, abort.signal, (done, total) => setProgress([done, total]));
      await useTracksStore.getState().save({ ...track, analysis });
    } catch (e) {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "L'analyse a échoué.");
    } finally {
      if (!abort.signal.aborted) setRunning(false);
    }
  };

  if (!consent) {
    return (
      <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm">
        <p>
          L'analyse envoie le tracé de la trace (simplifié) au service <strong>{OVERPASS_HOST}</strong> (OpenStreetMap)
          pour récupérer les voies voisines : types de voie, accès signalés, barrières. Aucune autre donnée n'est
          transmise.
        </p>
        <button
          type="button"
          onClick={() => setConsent(true)}
          className="min-h-11 w-full rounded-2xl bg-accent px-3 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Autoriser l'analyse des traces
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={running || !online}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-3 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        {running ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
        {running
          ? `Analyse en cours…${progress && progress[1] > 1 ? ` (${progress[0]}/${progress[1]})` : ''}`
          : track.analysis
            ? "Relancer l'analyse"
            : 'Analyser le trajet'}
      </button>
      {!online && <p className="text-xs text-danger">Hors connexion : l'analyse demande Internet.</p>}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface Props {
  kind: 'route' | 'track';
  id: string;
  onBack: () => void;
}

export function TraceDetail({ kind, id, onBack }: Props) {
  const route = useRoutesStore((s) => (kind === 'route' ? s.routes.find((r) => r.id === id) : undefined));
  const track = useTracksStore((s) => (kind === 'track' ? s.tracks.find((t) => t.id === id) : undefined));
  const shown = useDisplayStore((s) => isShown(s.shown, kind, id));
  const mapReady = useMapStore((s) => s.map !== null);

  const analysis = useMemo((): { events: TraceEvent[]; rating: Rating } | null => {
    if (track) return track.analysis ? { events: track.analysis.events, rating: track.analysis.rating } : null;
    if (!route) return null;
    return analysisOfRoute(route);
  }, [route, track]);

  const series = useMemo(() => (route ? routeSeries(route) : track ? trackSeries(track) : null), [route, track]);
  const shared = useMemo((): Shared | null => (route ? { kind: 'route', route } : track ? { kind: 'track', track } : null), [route, track]);
  const events = analysis?.events;
  // Tracé du parcours, pour déterminer la zone de carte à télécharger.
  const line = useMemo(
    (): LngLat[] => (route ? routePath(route) : track ? track.points.map((p): LngLat => [p[0], p[1]]) : []),
    [route, track],
  );

  useEffect(() => {
    useEventsStore.getState().setEvents(events ?? []);
    return () => useEventsStore.getState().setEvents([]);
  }, [events]);

  const item = route ?? track;
  // Moto, 4x4 et quad : le nombre de virages dit si le tracé passe par de petites routes sinueuses ou par de grands axes.
  const curves = useMemo(() => (item && isMotorized(item.activity) ? curviness(line) : null), [item, line]);
  const durationCal = useDurationFactor(item?.activity ?? '4x4');
  if (!item) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <ArrowLeft className="size-4" aria-hidden="true" /> Retour
        </button>
        <p className="text-sm text-muted">Ce parcours n'existe plus.</p>
      </div>
    );
  }

  const identity = identityOf(item);
  const stats = item.stats;
  const dash = '—';
  const split = route ? routeSplit(route) : (track?.analysis?.split ?? null);
  const difficult = (analysis?.events ?? []).filter((e) => KIND_INFO[e.kind].group === 'difficulty');
  const regulation = (analysis?.events ?? []).filter((e) => KIND_INFO[e.kind].group === 'regulation');
  const date = formatDate(route ? route.updatedAt : (track?.createdAt ?? 0));

  const fly = () => {
    useDisplayStore.getState().show(kind, id);
    const marks = useMarksStore.getState().marks;
    startFlyover(route ? routeFlyTarget(route, marks, durationCal.factor) : trackFlyTarget(track!, marks));
  };
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Retour à la liste"
          onClick={onBack}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft className="size-5" />
        </button>
        <TraceBadge identity={identity} size={32} />
        <div className="min-w-0">
          <div className="font-medium break-words">{item.name}</div>
          <div className="text-sm text-muted">
            {ACTIVITY_INFO[item.activity].label} · {route ? 'créé' : 'enregistré'} le {date}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => startNavigation(route ? { kind: 'route', route } : { kind: 'track', track: track! })}
        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-accent px-4 text-lg font-bold text-accent-fg shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Play className="size-6 fill-current" aria-hidden="true" />
        Démarrer la navigation
      </button>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => (route ? showRoute(route) : track && showTrack(track))}
          aria-pressed={shown}
          className={`flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
            shown ? 'bg-accent/15 text-fg ring-1 ring-accent' : 'bg-surface-2'
          }`}
        >
          <MapIcon className="size-4" aria-hidden="true" />
          {shown ? 'Recentrer sur la carte' : 'Afficher sur la carte'}
        </button>
        <button
          type="button"
          onClick={fly}
          disabled={line.length < 2 || !mapReady}
          className="flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        >
          <Rotate3d className="size-4" aria-hidden="true" />
          Survol 3D accéléré
        </button>
        {route && (
          <button
            type="button"
            onClick={() => editRoute(route)}
            className="flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Pencil className="size-4" aria-hidden="true" />
            Modifier, ajouter des étapes
          </button>
        )}
      </div>

      <Section title="Statistiques">
        <div className="grid grid-cols-3 gap-x-3 gap-y-3 rounded-2xl bg-surface-2 p-3">
          <Stat label="Distance" value={formatDistance(stats.distanceM)} />
          <Stat label={route ? 'Durée ≈' : 'Durée'} value={formatDuration(route ? stats.durationS * durationCal.factor : stats.durationS)} />
          {track ? (
            <Stat label="En mouvement" value={formatDuration(track.stats.movingS)} />
          ) : (
            <Stat label="Niveau choisi" value={DIFFICULTY_LABEL[route?.difficulty ?? 'medium']} />
          )}
          <Stat label="Dénivelé +" value={stats.ascentM === null ? dash : formatElevation(stats.ascentM)} />
          <Stat label="Dénivelé −" value={stats.descentM === null ? dash : formatElevation(stats.descentM)} />
          {track ? (
            <Stat label="Vitesse moy." value={track.stats.avgSpeedMs === null ? dash : `${formatSpeedKmh(track.stats.avgSpeedMs)} km/h`} />
          ) : (
            <Stat label="Alt. min / max" value={route?.stats.minEleM == null ? dash : `${formatElevation(route.stats.minEleM)} / ${formatElevation(route.stats.maxEleM ?? route.stats.minEleM)}`} />
          )}
          {track && <Stat label="Vitesse max" value={`${formatSpeedKmh(track.stats.maxSpeedMs)} km/h`} />}
          {curves && <Stat label="Virages" value={curves.label} />}
        </div>
        {route && durationCal.factor !== 1 && (
          <p className="text-xs text-muted">
            Durée ajustée ×{String(durationCal.factor).replace('.', ',')} d'après vos {durationCal.count} traces enregistrées ({ACTIVITY_INFO[route.activity].label}).
          </p>
        )}
      </Section>

      {series && (
        <Section title="Profil d'altitude">
          <ElevationProfile dist={series.dist} ele={series.ele} coords={series.coords} />
        </Section>
      )}

      <Section title="Notes">
        <NotesField
          value={item.notes ?? ''}
          onSave={(notes) => {
            if (route) void useRoutesStore.getState().save({ ...route, notes: notes || undefined });
            else if (track) void useTracksStore.getState().save({ ...track, notes: notes || undefined });
          }}
        />
      </Section>

      <Section title="Photos">
        <PhotosSection kind={kind} id={id} />
      </Section>

      {track && !track.analysis && (
        <Section title="Voies, difficultés et réglementation">
          <TrackAnalysisControl track={track} />
        </Section>
      )}

      {split && (
        <Section title="Types de voie">
          <SurfaceBar split={split} />
          {track?.analysis && track.analysis.unknownM >= 50 && (
            <p className="text-xs text-muted">
              {formatDistance(track.analysis.unknownM)} hors voie OpenStreetMap connue.
            </p>
          )}
        </Section>
      )}

      {analysis && (
        <>
          <Section title="Difficultés" aside={<RatingBadge rating={analysis.rating} activity={item.activity} />}>
            <EventList events={difficult} panel="right" empty="Aucun passage difficile relevé." />
            <FeedbackCard id={item.id} activity={item.activity} />
            {track?.analysis && !track.analysis.slopes && (
              <p className="text-xs text-muted">Pentes non évaluées : tuiles d'altitude indisponibles.</p>
            )}
          </Section>

          <Section title="Réglementation et obstacles">
            <EventList events={regulation} panel="right" empty="Aucun accès restreint signalé." />
            {isMotorized(item.activity) && (
              <p className="text-xs text-muted">Données OpenStreetMap parfois incomplètes : respectez la signalisation.</p>
            )}
          </Section>
        </>
      )}

      {track?.analysis && (
        <Section title="Mise à jour">
          <p className="text-xs text-muted">Analyse du {formatDate(track.analysis.at)}.</p>
          <TrackAnalysisControl track={track} />
        </Section>
      )}

      {route && (
        <Section title="Points d'intérêt">
          <PoiSection route={route} />
        </Section>
      )}

      {route && (
        <Section title={route.activity === 'vtt' || route.activity === 'rando' ? 'Autonomie en eau' : 'Autonomie carburant'}>
          <AutonomySection route={route} />
        </Section>
      )}

      {route && (
        <Section title="Météo et lumière du jour">
          <WeatherSection route={route} />
        </Section>
      )}

      {route && (
        <Section title="Road book">
          <RoadbookSection route={route} />
        </Section>
      )}

      <Section title="Carte hors ligne">
        <OfflineSection kind={kind} id={id} name={item.name} line={line} />
      </Section>

      {shared && (
        <Section title="Exporter et partager">
          <ExportSection item={shared} />
        </Section>
      )}
    </div>
  );
}
