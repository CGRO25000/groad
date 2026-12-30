import { BookOpen, Camera, ChevronDown, ChevronUp, Ellipsis, Gauge, Locate, Radio, RefreshCw, Search, Send, Square, TriangleAlert, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNow } from '@/app/useNow';
import { useSheetHeight } from '@/app/useSheetHeight';
import { useUiStore } from '@/app/uiStore';
import { useCompactLayout } from '@/app/useCompactLayout';
import { SheetHandle } from '@/components/SheetHandle';
import { useEventsStore } from '@/features/analysis/eventsStore';
import { RatingBadge } from '@/features/analysis/EventList';
import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { FeedbackCard } from '@/features/calibration/FeedbackCard';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useAddPhotos } from '@/features/photos/PhotosSection';
import { POI_INFO } from '@/features/poi/poi';
import { useTracksStore } from '@/features/recording/tracksStore';
import { NavRoadbook } from '@/features/roadbook/NavRoadbook';
import { useRoutesStore } from '@/features/routes/routesStore';
import { PathProfile } from '@/features/routes/PathProfile';
import { usableProfile } from '@/features/routes/profileSeries';
import { SurfaceLegend } from '@/features/routes/SurfaceLegend';
import { ShareButton } from '@/features/share/ShareButton';
import { shareRoute } from '@/features/share/shareRoute';
import { ArrivalNotify } from '@/features/live/ArrivalNotify';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatClock, formatDistance, formatDuration, formatElevation, formatSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { attentionAhead } from './attention';
import { etaSeconds } from './guidance';
import { useRoutePois } from './important';
import { instructionIcon } from './NavBanner';
import { NavSearch } from './NavSearch';
import { rerouteNow, setNavigationVoice, stopNavigation } from './navController';
import { useNavStore } from './navStore';

import { SURFACE_LABEL } from '@/features/routing/surfaces';

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-2xl leading-7 font-semibold tabular-nums">
        {value}
        {unit && <span className="ml-0.5 text-xs font-medium text-muted">{unit}</span>}
      </div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

// Grande valeur du tableau de bord, lisible de loin.
function BigMetric({ label, value, unit, wide }: { label: string; value: string; unit?: string; wide?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl bg-surface-2 px-3 py-2 ${wide ? 'col-span-2' : ''}`}>
      <div className={`truncate leading-none font-bold tabular-nums ${wide ? 'text-6xl' : 'text-3xl'} ${value === '—' ? 'text-muted' : ''}`}>
        {value}
        {unit && <span className="ml-1 text-base font-medium text-muted">{unit}</span>}
      </div>
      <div className="mt-1.5 text-xs tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

// Profil d'altitude du parcours suivi, avec la position du véhicule ; le profil enregistré du parcours sert tant que le tracé n'a pas changé (recalcul).
function NavProfile() {
  const path = useNavStore((s) => s.path);
  const route = useNavStore((s) => s.route);
  const distance = useNavStore((s) => s.progress?.distanceM ?? null);
  if (!path) return null;
  return <PathProfile coords={path.coords} known={usableProfile(route?.profile, path.totalM)} positionM={distance} />;
}

function Upcoming() {
  const instructions = useNavStore((s) => s.instructions);
  const nextIndex = useNavStore((s) => s.nextIndex);
  const distance = useNavStore((s) => s.progress?.distanceM ?? 0);
  const list = instructions.slice(nextIndex, nextIndex + 6);
  if (list.length === 0) return null;

  return (
    <ol className="space-y-1" aria-label="Prochaines indications">
      {list.map((instruction) => {
        const Icon = instructionIcon(instruction);
        return (
          <li key={instruction.id} className="flex min-h-11 items-center gap-3 rounded-2xl bg-surface-2 px-3 text-sm">
            <Icon className="size-5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{instruction.text}</span>
            <span className="shrink-0 tabular-nums text-muted">{formatDistance(Math.max(0, instruction.distanceM - distance))}</span>
          </li>
        );
      })}
    </ol>
  );
}

// Points d'intérêt du parcours situés devant, à moins de 2 km du tracé suivi.
function UpcomingPois() {
  const distance = useNavStore((s) => s.progress?.distanceM ?? 0);
  const located = useRoutePois();
  const list = located
    .filter((p) => p.alongM >= distance)
    .sort((a, b) => a.alongM - b.alongM)
    .slice(0, 3);
  if (list.length === 0) return null;

  return (
    <ul className="space-y-1" aria-label="Points d'intérêt à venir">
      {list.map(({ poi, alongM }) => (
        <li key={poi.id} className="flex min-h-11 items-center gap-3 rounded-2xl bg-surface-2 px-3 text-sm">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full text-xs text-white" style={{ background: POI_INFO[poi.kind].color }}>
            {POI_INFO[poi.kind].glyph}
          </span>
          <span className="min-w-0 flex-1 truncate">{poi.name}</span>
          <span className="shrink-0 tabular-nums text-muted">{formatDistance(Math.max(0, alongM - distance))}</span>
        </li>
      ))}
    </ul>
  );
}

// Passages difficiles ou réglementés à venir sur le parcours (5 km devant).
function Attention() {
  const attention = useNavStore((s) => s.attention);
  const distance = useNavStore((s) => s.progress?.distanceM ?? 0);
  const list = attentionAhead(attention, distance, 5000).slice(0, 4);
  if (list.length === 0) return null;

  return (
    <ul className="space-y-1" aria-label="Points d'attention">
      {list.map((item) => (
        <li key={`${item.distanceM}-${item.event.kind}`} className="flex min-h-11 items-center gap-3 rounded-2xl bg-[#fde68a] px-3 text-sm text-[#111827]">
          <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate font-medium">{item.event.label}</span>
          <span className="shrink-0 tabular-nums">{formatDistance(Math.max(0, item.distanceM - distance))}</span>
        </li>
      ))}
    </ul>
  );
}

const ICON_BUTTON_BASE = 'grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent';

// Arrêt en deux touchers (le premier arme, le second confirme) : plus fluide qu'une boîte de dialogue sur téléphone, et protège d'un toucher accidentel.
function StopButton({ arrived, compact = false }: { arrived: boolean; compact?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  const label = arrived ? 'Terminer' : armed ? 'Confirmer l\'arrêt' : compact ? 'Arrêter' : 'Arrêter la navigation';
  return (
    <button
      type="button"
      aria-label={arrived ? 'Terminer la navigation' : armed ? 'Confirmer l\'arrêt de la navigation' : 'Arrêter la navigation'}
      onClick={() => {
        if (arrived || armed) stopNavigation();
        else setArmed(true);
      }}
      className={`flex items-center justify-center gap-2 rounded-2xl font-bold shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        compact ? 'min-h-12 shrink-0 px-4 text-base' : 'min-h-14 w-full gap-3 px-4 text-lg'
      } ${arrived ? 'bg-accent text-accent-fg' : armed ? 'bg-[#991b1b] text-white ring-2 ring-white' : 'bg-[#dc2626] text-white'}`}
    >
      <Square className="size-5 fill-current" aria-hidden="true" />
      {label}
    </button>
  );
}

// Bouton bien visible pour revenir sur le véhicule quand la carte a été déplacée à la main.
function RecenterButton({ compact }: { compact: boolean }) {
  const follow = useGpsStore((s) => s.follow);
  if (follow === 'heading') return null;
  return (
    <button
      type="button"
      onClick={() => useGpsStore.getState().setFollow('heading')}
      className={`kb-hide fixed left-1/2 z-30 flex min-h-14 -translate-x-1/2 items-center gap-2 rounded-full bg-accent px-6 text-lg font-bold text-accent-fg shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${compact ? '' : 'md:left-[calc(50%+12rem)]'}`}
      style={{ bottom: 'calc(var(--sheet-h, 0px) + var(--safe-bottom) + 1rem)' }}
    >
      <Locate className="size-6" aria-hidden="true" />
      Recentrer
    </button>
  );
}

export default function NavigationPanel() {
  const ref = useRef<HTMLElement>(null);
  const compact = useCompactLayout();
  useSheetHeight(ref, compact);

  const status = useNavStore((s) => s.status);
  const name = useNavStore((s) => s.name);
  const activity = useNavStore((s) => s.activity);
  const path = useNavStore((s) => s.path);
  const progress = useNavStore((s) => s.progress);
  const speedMs = useNavStore((s) => s.speedMs);
  const startedAt = useNavStore((s) => s.startedAt);
  const muted = useNavStore((s) => s.voiceMuted);
  const source = useNavStore((s) => s.source);
  // Les photos ne se joignent qu'à un parcours ou une trace enregistrés (pas à un itinéraire rapide non sauvegardé).
  const routeTarget = useRoutesStore((s) => (source?.kind === 'route' && s.routes.some((r) => r.id === source.id) ? source : null));
  const trackTarget = useTracksStore((s) => (source?.kind === 'track' && s.tracks.some((t) => t.id === source.id) ? source : null));
  const photoTarget = routeTarget ?? trackTarget;
  const finishedRoute = useRoutesStore((s) => (source?.kind === 'route' ? (s.routes.find((r) => r.id === source.id) ?? null) : null));
  const gps = useGpsStore((s) => s.status);
  const speed = useGpsStore((s) => s.speed);
  const heading = useGpsStore((s) => s.heading);
  const altitude = useGpsStore((s) => s.fix?.altitude ?? null);
  const navDashboard = useSettingsStore((s) => s.navDashboard);
  const ICON_BUTTON = navDashboard ? ICON_BUTTON_BASE.replace('size-11', 'size-14') : ICON_BUTTON_BASE;
  const navVoice = useSettingsStore((s) => s.navVoice);
  const voiceAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  const voiceOn = navVoice && !muted;
  const navWarnings = useSettingsStore((s) => s.navWarnings);
  const offRoute = useNavStore((s) => s.offRoute);
  const reroute = useNavStore((s) => s.reroute);
  const attention = useNavStore((s) => s.attention);
  const now = useNow();
  const hasRoute = useNavStore((s) => s.route !== null);
  const [searching, setSearching] = useState(false);
  const showBook = useNavStore((s) => s.bookOpen);
  const sheetCollapsed = useNavStore((s) => s.sheetCollapsed);
  const [expanded, setExpanded] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const addPhotos = useAddPhotos(photoTarget);

  // Repères des passages sur la carte pendant la navigation.
  useEffect(() => {
    useEventsStore.getState().setEvents(attention.map((a) => a.event));
    return () => useEventsStore.getState().setEvents([]);
  }, [attention]);

  useEffect(() => {
    if (!actionsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setActionsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setActionsOpen(false);
        actionsButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [actionsOpen]);

  if (!path) return null;

  const arrived = status === 'arrived';
  const collapsed = sheetCollapsed && !arrived;
  const book = showBook && hasRoute && !searching && !arrived;
  const remainingM = progress ? Math.max(0, path.totalM - progress.distanceM) : path.totalM;
  const etaS = etaSeconds(remainingM, speedMs, activity);
  const doneRatio = progress ? Math.min(1, progress.distanceM / path.totalM) : 0;
  const surfaceNow = progress ? [...path.surface].reverse().find(([start]) => start <= progress.distanceM)?.[1] : undefined;
  const elapsedS = startedAt === null ? 0 : (now - startedAt) / 1000;
  const dash = '—';
  const toggleVoice = () => setNavigationVoice(!voiceOn);
  const openLive = () => {
    if (useUiStore.getState().panel !== 'live') useUiStore.getState().togglePanel('live');
  };
  const actionClass = compact
    ? `flex ${navDashboard ? 'min-h-14' : 'min-h-11'} w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent`
    : `${ICON_BUTTON} bg-surface-2`;
  const actions = (
    <>
      {!arrived && (
        <button
          type="button"
          aria-label="Rechercher un lieu"
          title="Rechercher un lieu"
          aria-pressed={searching}
          onClick={() => { setSearching((value) => !value); setActionsOpen(false); }}
          className={`${actionClass} ${searching && !compact ? 'bg-accent! text-accent-fg!' : ''}`}
        >
          <Search className="size-5" aria-hidden="true" />
          {compact && <span>Rechercher un lieu</span>}
        </button>
      )}
      {compact && !arrived && voiceAvailable && (
        <button
          type="button"
          aria-label={voiceOn ? 'Désactiver les annonces vocales' : 'Activer les annonces vocales'}
          aria-pressed={voiceOn}
          onClick={() => { toggleVoice(); setActionsOpen(false); }}
          className={actionClass}
        >
          {voiceOn ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
          <span>{voiceOn ? 'Désactiver la voix' : 'Activer la voix'}</span>
        </button>
      )}
      {photoTarget && !arrived && (
        <button
          type="button"
          aria-label="Prendre une photo"
          title="Prendre une photo"
          onClick={() => { camera.current?.click(); setActionsOpen(false); }}
          className={actionClass}
        >
          <Camera className="size-5" aria-hidden="true" />
          {compact && <span>Prendre une photo</span>}
        </button>
      )}
      {hasRoute && !arrived && (
        <button
          type="button"
          aria-label={showBook ? 'Masquer le road book' : 'Afficher le road book'}
          title={showBook ? 'Masquer le road book' : 'Afficher le road book'}
          aria-pressed={showBook}
          onClick={() => { useNavStore.getState().setBookOpen(!showBook); setSearching(false); setActionsOpen(false); }}
          className={`${actionClass} ${showBook && !compact ? 'bg-accent! text-accent-fg!' : ''}`}
        >
          <BookOpen className="size-5" aria-hidden="true" />
          {compact && <span>{showBook ? 'Masquer le road book' : 'Afficher le road book'}</span>}
        </button>
      )}
      {compact && (
        <button
          type="button"
          aria-label="Partager le trajet"
          title="Partager le trajet"
          onClick={() => { void shareRoute({ name, activity, coords: path.coords }); setActionsOpen(false); }}
          className={actionClass}
        >
          <Send className="size-5" aria-hidden="true" />
          <span>Partager le trajet</span>
        </button>
      )}
      {compact && !arrived && (
        <button
          type="button"
          aria-label="Partager en direct"
          title="Partager en direct"
          onClick={() => { openLive(); setActionsOpen(false); }}
          className={actionClass}
        >
          <Radio className="size-5" aria-hidden="true" />
          <span>Partager en direct</span>
        </button>
      )}
      <ShareButton large={!compact} menu={compact} onAction={() => setActionsOpen(false)} />
      {!arrived && (
        <button
          type="button"
          aria-label="Tableau de bord"
          title="Tableau de bord"
          aria-pressed={navDashboard}
          onClick={() => { useSettingsStore.getState().setNavDashboard(!navDashboard); setActionsOpen(false); }}
          className={`${actionClass} ${navDashboard && !compact ? 'bg-accent! text-accent-fg!' : ''}`}
        >
          <Gauge className="size-5" aria-hidden="true" />
          {compact && <span>Tableau de bord</span>}
        </button>
      )}
    </>
  );

  return (
    <>
      <section
        ref={ref}
        aria-label="Navigation"
        className={`animate-sheet fixed ${actionsOpen ? 'z-50' : 'z-30'} flex flex-col bg-surface text-fg shadow-2xl ring-1 ring-line ${compact
          ? `inset-x-0 bottom-0 rounded-t-3xl ${book ? 'h-[52dvh]' : 'max-h-[56dvh]'}`
          : `left-4 w-96 rounded-3xl ${book ? 'top-[calc(var(--safe-top)+var(--btn)+1.5rem)] bottom-4' : 'top-[calc(var(--safe-top)+var(--btn)+1.5rem)] max-h-[56dvh]'}`}`}
      >
        {!arrived && (
          <SheetHandle
            collapsed={collapsed}
            onToggle={() => { setActionsOpen(false); useNavStore.getState().setSheetCollapsed(!collapsed); }}
            what="le panneau de navigation"
            showOnWide={compact}
          />
        )}
        {collapsed && compact && (
          <div className="flex items-center gap-3 px-4 pb-[calc(var(--safe-bottom)+0.75rem)]">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xl leading-6 font-semibold tabular-nums">
                {formatDistance(remainingM)}
                <span className="ml-2 text-base font-medium text-muted">
                  {new Date(now + etaS * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div className="text-[11px] tracking-wide text-muted uppercase">Restant · arrivée</div>
            </div>
            {voiceAvailable && (
              <button
                type="button"
                aria-label={voiceOn ? 'Désactiver les annonces vocales' : 'Activer les annonces vocales'}
                title={voiceOn ? 'Désactiver les annonces vocales' : 'Activer les annonces vocales'}
                aria-pressed={voiceOn}
                onClick={toggleVoice}
                className={`${ICON_BUTTON} bg-surface-2`}
              >
                {voiceOn ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
              </button>
            )}
            <StopButton arrived={false} compact />
          </div>
        )}
        <div className={collapsed && compact ? 'hidden' : 'contents'}>
        <header className={`flex items-center gap-2 px-4 pb-2 ${compact ? '' : 'pt-3'}`}>
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{name}</h2>
          {photoTarget && !arrived && (
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(event) => {
                const input = event.currentTarget;
                void addPhotos(input.files, true).then(() => (input.value = ''));
              }}
            />
          )}
          {compact ? (
            <div ref={actionsRef} className="relative shrink-0">
              <button
                ref={actionsButton}
                type="button"
                aria-label="Actions de navigation"
                title="Actions de navigation"
                aria-expanded={actionsOpen}
                aria-controls={actionsOpen ? actionsId : undefined}
                onClick={() => setActionsOpen((value) => !value)}
                className={`${ICON_BUTTON} ${actionsOpen ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                <Ellipsis className="size-5" aria-hidden="true" />
              </button>
              {actionsOpen && (
                <div id={actionsId} role="group" aria-label="Actions de navigation" className="absolute right-0 bottom-[calc(100%+0.5rem)] z-40 max-h-[45dvh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg bg-surface p-1 shadow-xl ring-1 ring-line">
                  {actions}
                </div>
              )}
            </div>
          ) : <div className="flex items-center gap-2">{actions}</div>}
          {!arrived && !book && (
            <button
              type="button"
              aria-label={expanded ? 'Réduire le panneau' : 'Développer le panneau'}
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className={`${ICON_BUTTON} bg-surface-2`}
            >
              {expanded ? <ChevronDown className="size-5" /> : <ChevronUp className="size-5" />}
            </button>
          )}
        </header>

        {book ? (
          <div className="flex min-h-0 flex-1 flex-col px-2">
            <div className="flex items-baseline justify-between gap-3 px-2 pb-1.5 text-sm">
              <span className="font-semibold tabular-nums">{formatDistance(remainingM)} restants</span>
              <span className="text-muted tabular-nums">
                {new Date(now + etaS * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <NavRoadbook />
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-2">
            {arrived ? (
              <>
                <div className="grid grid-cols-3 gap-x-2">
                  <Metric label="Distance" value={formatDistance(path.totalM)} />
                  <Metric label="Durée" value={formatClock(elapsedS)} />
                  <Metric label="Vitesse moy." value={elapsedS > 0 ? formatSpeedKmh(path.totalM / elapsedS) : dash} unit="km/h" />
                </div>
                <ArrivalNotify name={name} />
                {finishedRoute && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">Difficulté estimée</span>
                      <RatingBadge rating={analysisOfRoute(finishedRoute).rating} activity={finishedRoute.activity} />
                    </div>
                    <FeedbackCard id={finishedRoute.id} activity={finishedRoute.activity} />
                  </div>
                )}
              </>
            ) : searching ? (
              <NavSearch onClose={() => setSearching(false)} />
            ) : (
              <>
                {navDashboard ? (
                  <div className="grid grid-cols-2 gap-2" aria-label="Tableau de bord" role="group">
                    <BigMetric wide label="Vitesse" value={speed === null ? dash : formatSpeedKmh(speed)} unit="km/h" />
                    <BigMetric label="Cap" value={heading === null ? dash : `${Math.round(heading)}° ${cardinal(heading)}`} />
                    <BigMetric label="Altitude" value={altitude === null ? dash : formatElevation(altitude)} />
                    <BigMetric label="Restant" value={formatDistance(remainingM)} />
                    <BigMetric label="Arrivée ≈" value={new Date(now + etaS * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-x-2">
                    <Metric label="Restant" value={formatDistance(remainingM)} />
                    <Metric label="Arrivée ≈" value={new Date(now + etaS * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} />
                    <Metric label="Vitesse" value={speed === null ? dash : formatSpeedKmh(speed)} unit="km/h" />
                  </div>
                )}

                <div
                  role="progressbar"
                  aria-label="Avancement du parcours"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(doneRatio * 100)}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${doneRatio * 100}%` }} />
                </div>

                {!compact && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void shareRoute({ name, activity, coords: path.coords })}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <Send className="size-4" aria-hidden="true" />
                      Partager le trajet
                    </button>
                    <button
                      type="button"
                      onClick={openLive}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <Radio className="size-4" aria-hidden="true" />
                      Partager en direct
                    </button>
                  </div>
                )}

                {gps === 'lost' && <p className="text-sm text-danger">Signal GPS perdu : le guidage reprendra au retour du signal.</p>}

                {offRoute && reroute.status !== 'computing' && (
                  <button
                    type="button"
                    onClick={() => void rerouteNow()}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Recalculer l'itinéraire
                  </button>
                )}

                {expanded && (
                  <>
                    {surfaceNow && <p className="text-sm text-muted">Voie (OSM) : {SURFACE_LABEL[surfaceNow].toLowerCase()}</p>}
                    {path.surface.length > 0 && <SurfaceLegend kinds={path.surface.map(([, kind]) => kind)} />}
                    <div className="grid grid-cols-2 gap-x-2">
                      <Metric label="Durée restante ≈" value={formatDuration(etaS)} />
                      <Metric label="Recalculs" value={String(reroute.count)} />
                    </div>
                    <NavProfile />
                    {voiceAvailable && !compact && (
                      <button
                        type="button"
                        aria-pressed={voiceOn}
                        onClick={toggleVoice}
                        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {voiceOn ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
                        {voiceOn ? 'Voix active' : 'Activer la voix'}
                      </button>
                    )}
                    <Upcoming />
                    {navWarnings && <Attention />}
                    <UpcomingPois />
                  </>
                )}
              </>
            )}
          </div>
        )}

        <footer className="shrink-0 px-4 pt-2 pb-[calc(var(--safe-bottom)+0.75rem)]">
          <StopButton arrived={arrived} />
        </footer>
        </div>
      </section>
      {!arrived && <RecenterButton compact={compact} />}
    </>
  );
}
