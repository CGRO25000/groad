import { CircleDot, Ellipsis, FolderOpen, Layers, Luggage, MapPinPlus, Maximize, Minimize, Navigation, Settings, Waypoints, WifiOff, Wrench, type LucideIcon } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/IconButton';
import { Splash } from '@/components/Splash';
import { ToastHost } from '@/components/ToastHost';
import { GpsPanel } from '@/features/gps/GpsPanel';
import { useImportStore } from '@/features/exchange/importStore';
import { useBackupStore } from '@/features/backup/backupStore';
import { useScanStore } from '@/features/share/scanStore';
import { WelcomeCard } from '@/features/welcome/WelcomeCard';
import { useGpsHelpStore } from '@/features/gps/gpsHelpStore';
import { bootBreadcrumb } from '@/features/breadcrumb/breadcrumbStore';
import { useMarksStore } from '@/features/marks/marksStore';
import { markHere } from '@/features/marks/quickMark';
import { useMeasureStore } from '@/features/measure/measureStore';
import { useCoordsStore } from '@/features/coords/coordsStore';
import { useTiltStore } from '@/features/tilt/tiltStore';
import { startBackupReminder } from '@/features/backup/reminder';
import { useShareLinkIntake } from '@/features/share/shareFlow';
import { useFileDrop } from '@/features/exchange/importFlow';
import { LocateButton } from '@/features/gps/LocateButton';
import { CompassButton } from '@/features/map/MapButtons';
import { useDisplayStore } from '@/features/display/displayStore';
import { useMapStore } from '@/features/map/mapStore';
import { useFlyoverStore } from '@/features/flyover/flyoverStore';
import { useView3dStore } from '@/features/map/view3dStore';
import { LiveBanner } from '@/features/live/LiveBanner';
import { bootLive } from '@/features/live/liveController';
import { bootGroup } from '@/features/live/group/groupController';
import { bootPower } from '@/features/power/power';
import { bootSafety } from '@/features/safety/safetyController';
import { useSafetyStore } from '@/features/safety/safetyStore';
import { NavBanner } from '@/features/navigation/NavBanner';
import { useNavStore } from '@/features/navigation/navStore';
import { bootOfflineMode, useOfflineModeStore } from '@/features/offline/offlineMode';
import { usePoiMapStore } from '@/features/poi/poiMapStore';
import { usePoiStore } from '@/features/poi/poiStore';
import { openQuickNav } from '@/features/quicknav/quickNav';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { bootRecorder, openRecorder } from '@/features/recording/recorder';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { startNewRoute } from '@/features/routes/routeActions';
import { useTripImportStore } from '@/features/trips/tripImportStore';
import { useTripRunStore } from '@/features/trips/tripRunStore';
import { useTripMapStore } from '@/features/trips/tripMapStore';
import { useFullscreen } from './useFullscreen';
import { useCompactLayout } from './useCompactLayout';
import { useOnlineStatus } from './useOnlineStatus';
import { useThemeEffect } from './useThemeEffect';
import { useSheetHeightValue } from './useSheetHeight';
import { bootKeyboard } from './useKeyboard';
import { useUiStore } from './uiStore';
import { t } from '@/i18n/i18n';

const MapScreen = lazy(() => import('@/features/map/MapScreen'));
const LayersPanel = lazy(() => import('@/features/map/LayersPanel'));
const SettingsPanel = lazy(() => import('@/features/settings/SettingsPanel'));
const RoutesPanel = lazy(() => import('@/features/routes/RoutesPanel'));
const GaragePanel = lazy(() => import('@/features/garage/GaragePanel'));
const QuickNavSheet = lazy(() => import('@/features/quicknav/QuickNavSheet'));
const PoiEditor = lazy(() => import('@/features/poi/PoiPanels').then((m) => ({ default: m.PoiEditor })));
const PoiPlacementBanner = lazy(() => import('@/features/poi/PoiPanels').then((m) => ({ default: m.PoiPlacementBanner })));
const PoiCard = lazy(() => import('@/features/poi/PoiPanels').then((m) => ({ default: m.PoiCard })));
const PoiResultsBar = lazy(() => import('@/features/poi/PoiPanels').then((m) => ({ default: m.PoiResultsBar })));
const RouteEditorPanel = lazy(() => import('@/features/routes/RouteEditorPanel'));
const EditorMapBar = lazy(() => import('@/features/routes/EditorMapBar'));
const RecordingPanel = lazy(() => import('@/features/recording/RecordingPanel'));
const NavigationPanel = lazy(() => import('@/features/navigation/NavigationPanel'));
const ImportReview = lazy(() => import('@/features/exchange/ImportReview'));
const BackupReview = lazy(() => import('@/features/backup/BackupReview'));
const QrScanner = lazy(() => import('@/features/share/QrScanner'));
const GpsHelp = lazy(() => import('@/features/gps/GpsHelp'));
const CoordsPanel = lazy(() => import('@/features/coords/CoordsPanel'));
const ToolsPanel = lazy(() => import('@/features/tools/ToolsPanel'));
const StatsPanel = lazy(() => import('@/features/stats/StatsPanel'));
const LivePanel = lazy(() => import('@/features/live/LivePanel'));
const HelpPanel = lazy(() => import('@/features/help/HelpPanel'));
const FeedbackPanel = lazy(() => import('@/features/feedback/FeedbackPanel'));
const SafetyPanel = lazy(() => import('@/features/safety/SafetyPanel'));
const OfflinePanel = lazy(() => import('@/features/offline/OfflinePanel'));
const SafetyAlert = lazy(() => import('@/features/safety/SafetyAlert'));
const FlyoverBar = lazy(() => import('@/features/flyover/FlyoverBar').then((m) => ({ default: m.FlyoverBar })));
const FlyoverHud = lazy(() => import('@/features/flyover/FlyoverHud').then((m) => ({ default: m.FlyoverHud })));
const MarkCard = lazy(() => import('@/features/marks/MarkCard').then((m) => ({ default: m.MarkCard })));
const PickedPointCard = lazy(() => import('@/features/coords/PickedPointCard').then((m) => ({ default: m.PickedPointCard })));
const MeasureCard = lazy(() => import('@/features/measure/MeasureCard').then((m) => ({ default: m.MeasureCard })));
const TiltCard = lazy(() => import('@/features/tilt/TiltCard').then((m) => ({ default: m.TiltCard })));
const TripsPanel = lazy(() => import('@/features/trips/TripsPanel'));
const TripImportReview = lazy(() => import('@/features/trips/TripImportReview'));
const TripRunCard = lazy(() => import('@/features/trips/TripRunCard').then((m) => ({ default: m.TripRunCard })));

interface DockButtonProps {
  label: string;
  text: string;
  icon: LucideIcon;
  active?: boolean;
  onClick: () => void;
}

function DockButton({ label, text, icon: Icon, active, onClick }: DockButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-(--btn) min-w-14 shrink-0 max-[359px]:min-w-11 max-[359px]:px-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
        active ? 'bg-accent text-accent-fg' : 'text-fg hover:bg-surface-2'
      }`}
    >
      <Icon className="size-[calc(var(--btn)*0.4)]" aria-hidden="true" />
      {text}
    </button>
  );
}

export default function App() {
  useThemeEffect();
  useFileDrop();
  useShareLinkIntake();
  const importing = useImportStore((s) => s.pending !== null);
  const restoring = useBackupStore((s) => s.pending !== null);
  const scanning = useScanStore((s) => s.open);
  const gpsHelp = useGpsHelpStore((s) => s.open);
  const markOpen = useMarksStore((s) => s.focusId !== null);
  const measuring = useMeasureStore((s) => s.active);
  const tiltOpen = useTiltStore((s) => s.open);
  const pickedPoint = useCoordsStore((s) => s.target !== null);
  const tripImporting = useTripImportStore((s) => s.pending !== null);
  const tripRunning = useTripRunStore((s) => s.tripId !== null);
  const safetyAlert = useSafetyStore((s) => s.alert !== null);
  const online = useOnlineStatus();
  const compact = useCompactLayout();
  const offlineMode = useOfflineModeStore((s) => s.on);
  const fullscreen = useFullscreen();
  const panel = useUiStore((s) => s.panel);
  const panelCollapsed = useUiStore((s) => s.panelCollapsed);
  const togglePanel = useUiStore((s) => s.togglePanel);
  const editing = useEditorStore((s) => s.active);
  const recording = useRecorderStore((s) => s.status !== 'idle');
  const navigating = useNavStore((s) => s.status !== 'idle');
  const bookOpen = useNavStore((s) => s.bookOpen && s.status === 'running');
  const quick = useQuickNavStore((s) => s.active);
  const flying = useFlyoverStore((s) => s.active);
  const displayedRoute = useDisplayStore((s) => s.shown !== null);
  const displayedTrip = useTripMapStore((s) => s.tripId !== null);
  const placingPoi = usePoiStore((s) => s.placingFor !== null);
  const poiDraft = usePoiStore((s) => s.draft !== null);
  const poiFocused = usePoiMapStore((s) => s.focus !== null);
  // Lieux trouvés encore sur la carte alors que le panneau de recherche est fermé.
  const poiResults = usePoiMapStore((s) => s.results.length > 0 && !s.finderOpen);
  const sheetOpen = editing || recording || navigating || quick || flying;
  const viewingRoute = !sheetOpen && (displayedRoute || displayedTrip);
  const simplifiedMap = compact && (navigating || viewingRoute);
  const [mapToolsOpen, setMapToolsOpen] = useState(false);
  const sheetH = useSheetHeightValue();
  // Peu de carte visible au-dessus de la feuille : les boutons du côté gauche se retirent pour la laisser libre.
  const cramped = compact && window.innerHeight - sheetH < 380;
  const mapToolsRef = useRef<HTMLDivElement>(null);
  const map = useMapStore((s) => s.map);
  const view3d = useView3dStore((s) => s.on);
  const toggle3d = useView3dStore((s) => s.toggle);

  useEffect(() => bootKeyboard(), []);

  useEffect(() => {
    if (!simplifiedMap) setMapToolsOpen(false);
  }, [simplifiedMap]);

  useEffect(() => {
    if (!mapToolsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!mapToolsRef.current?.contains(event.target as Node)) setMapToolsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMapToolsOpen(false);
        mapToolsRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Outils de la carte"]')?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', onKey);
    };
  }, [mapToolsOpen]);

  useEffect(() => {
    void import('@/features/routes/boot').then((m) => m.bootRoutes());
    void bootRecorder();
    bootOfflineMode();
    void useMarksStore.getState().load();
    bootBreadcrumb();
    void import('@/features/stats/reminder').then((m) => m.bootMaintenanceReminder());
    const stopReminder = startBackupReminder();
    const stopLive = bootLive();
    const stopSafety = bootSafety();
    const stopGroup = bootGroup();
    const stopPower = bootPower();
    let stopTrips: (() => void) | null = null;
    let unmounted = false;
    void import('@/features/trips/tripRun').then((m) => {
      if (unmounted) return;
      stopTrips = m.bootTripRun();
    });
    let stopCloud: (() => void) | null = null;
    void import('@/features/cloud/boot').then((m) => {
      if (!unmounted) stopCloud = m.bootCloud();
    });
    // Les panneaux sont chargés en tâche de fond une fois la carte affichée : leur ouverture est alors immédiate.
    const prefetch = () => {
      void import('@/features/quicknav/QuickNavSheet');
      void import('@/features/routes/RoutesPanel');
      void import('@/features/routes/RouteEditorPanel');
      void import('@/features/routes/EditorMapBar');
      void import('@/features/navigation/NavigationPanel');
      void import('@/features/recording/RecordingPanel');
      void import('@/features/settings/SettingsPanel');
    };
    const idle = typeof window.requestIdleCallback === 'function';
    const handle = idle ? window.requestIdleCallback(prefetch, { timeout: 4000 }) : window.setTimeout(prefetch, 2500);
    return () => {
      stopReminder();
      stopLive();
      stopSafety();
      stopGroup();
      stopPower();
      unmounted = true;
      stopTrips?.();
      stopCloud?.();
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, []);

  // Sur grand écran le panneau occupe la droite : les contrôles se décalent. Sur mobile, la feuille couvre le bas.
  const rightOffset = panel ? 'md:right-[26rem]' : '';

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-surface text-fg">
      <Suspense fallback={<Splash />}>
        <MapScreen />
      </Suspense>

      {!simplifiedMap && !cramped && !flying && <div className="kb-hide edge-t edge-l absolute z-20 flex flex-col gap-3">
        <IconButton label={t('Paramètres')} active={panel === 'settings'} onClick={() => togglePanel('settings')}>
          <Settings />
        </IconButton>
        <IconButton label={t('Outils')} active={panel === 'tools'} onClick={() => togglePanel('tools')}>
          <Wrench />
        </IconButton>
      </div>}

      <div className="edge-t pointer-events-none absolute left-1/2 z-20 flex w-[min(24rem,calc(100vw-2*(var(--btn)+1.25rem)))] -translate-x-1/2 flex-col items-center gap-2">
        {!online && (
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-medium shadow-lg ring-1 ring-line"
          >
            <WifiOff className="size-4 text-accent" aria-hidden="true" />
            {offlineMode ? 'Mode hors ligne' : 'Hors connexion'}
            {offlineMode && (
              <button
                type="button"
                onClick={() => useOfflineModeStore.getState().setOn(false)}
                className="ml-1 min-h-11 rounded-full bg-surface-2 px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-accent"
              >
                Quitter
              </button>
            )}
          </div>
        )}
        <NavBanner />
        <LiveBanner />
        <Suspense fallback={null}>{flying && <FlyoverHud />}</Suspense>
        <Suspense fallback={null}>{tripRunning && <TripRunCard />}</Suspense>
        {!sheetOpen && !panel && <WelcomeCard />}
        <Suspense fallback={null}>{placingPoi && <PoiPlacementBanner />}</Suspense>
        <Suspense fallback={null}>{poiFocused && <PoiCard />}</Suspense>
        <Suspense fallback={null}>{poiResults && <PoiResultsBar />}</Suspense>
        {!recording && !navigating && !viewingRoute && !flying && !(compact && panel) && <GpsPanel compactOnMobile={compact} />}
        <Suspense fallback={null}>{markOpen && <MarkCard />}</Suspense>
        <Suspense fallback={null}>{pickedPoint && !sheetOpen && !markOpen && !poiFocused && !placingPoi && !measuring && panel !== 'coords' && !(compact && panel) && <PickedPointCard />}</Suspense>
        <Suspense fallback={null}>{measuring && <MeasureCard />}</Suspense>
        <Suspense fallback={null}>{tiltOpen && <TiltCard />}</Suspense>
      </div>

      <div className={`kb-hide edge-t edge-r absolute z-20 flex flex-col gap-3 transition-[right] ${rightOffset}`}>
        <CompassButton />
        {fullscreen.supported && !simplifiedMap && (
          <IconButton
            label={fullscreen.active ? 'Quitter le plein écran' : 'Plein écran'}
            active={fullscreen.active}
            onClick={fullscreen.toggle}
            className={sheetOpen ? 'max-md:hidden' : ''}
          >
            {fullscreen.active ? <Minimize /> : <Maximize />}
          </IconButton>
        )}
      </div>

      {!simplifiedMap && !flying && <div
        className={`kb-hide bottom-clear edge-r absolute z-20 flex max-h-[calc(100dvh-var(--safe-bottom)-max(var(--dock-top),var(--sheet-h))-var(--safe-top)-var(--btn)-1.5rem)] flex-col flex-wrap-reverse justify-end gap-3 transition-[right,bottom] duration-200 ease-out ${rightOffset} ${panel && !panelCollapsed ? 'max-md:hidden' : ''}`}
      >
        <IconButton label={t('Couches cartographiques')} active={panel === 'layers'} onClick={() => togglePanel('layers')} className={bookOpen ? 'max-md:hidden' : ''}>
          <Layers />
        </IconButton>
        <IconButton label={t('Vue 3D')} disabled={!map} active={view3d} onClick={toggle3d} className={bookOpen ? 'max-md:hidden' : ''}>
          <span className="text-[calc(var(--btn)*0.3)] leading-none font-bold">3D</span>
        </IconButton>
        <IconButton label={t('Marquer ici')} onClick={markHere}>
          <MapPinPlus />
        </IconButton>
        <LocateButton />
      </div>}

      {simplifiedMap && (
        <div ref={mapToolsRef} className={`kb-hide bottom-clear edge-r absolute ${mapToolsOpen ? 'z-50' : 'z-20'} flex flex-col items-end gap-2 transition-[bottom] duration-200 ease-out`}>
          {mapToolsOpen && (
            <div role="group" aria-label={t('Outils de la carte')} className="grid max-h-[45dvh] grid-cols-2 gap-2 overflow-y-auto rounded-lg bg-surface p-2 shadow-xl ring-1 ring-line" onClick={() => setMapToolsOpen(false)}>
              <IconButton label={t('Paramètres')} active={panel === 'settings'} onClick={() => togglePanel('settings')}><Settings /></IconButton>
              <IconButton label={t('Outils')} active={panel === 'tools'} onClick={() => togglePanel('tools')}><Wrench /></IconButton>
              <IconButton label={t('Couches cartographiques')} active={panel === 'layers'} onClick={() => togglePanel('layers')}><Layers /></IconButton>
              <IconButton label={t('Vue 3D')} disabled={!map} active={view3d} onClick={toggle3d}><span className="text-[calc(var(--btn)*0.3)] leading-none font-bold">3D</span></IconButton>
              <IconButton label={t('Marquer ici')} onClick={markHere}><MapPinPlus /></IconButton>
              <LocateButton />
              {fullscreen.supported && (
                <IconButton label={fullscreen.active ? 'Quitter le plein écran' : 'Plein écran'} active={fullscreen.active} onClick={fullscreen.toggle}>
                  {fullscreen.active ? <Minimize /> : <Maximize />}
                </IconButton>
              )}
            </div>
          )}
          <IconButton label={t('Outils de la carte')} active={mapToolsOpen} aria-expanded={mapToolsOpen} onClick={() => setMapToolsOpen((value) => !value)}><Ellipsis /></IconButton>
        </div>
      )}

      {!sheetOpen && (
        <nav
          aria-label={t('Parcours')}
          className={`edge-l edge-r no-scrollbar absolute bottom-[calc(var(--safe-bottom)+0.75rem)] z-20 mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-3xl bg-surface/95 p-2 shadow-lg ring-1 ring-line max-[359px]:gap-0.5 max-[359px]:p-1.5 ${panel ? 'max-md:hidden' : ''}`}
        >
          <DockButton label={t('Naviguer vers une destination')} text={t('Naviguer')} icon={Navigation} onClick={openQuickNav} />
          <DockButton label={t('Créer un parcours')} text={t('Créer')} icon={Waypoints} onClick={startNewRoute} />
          <DockButton label={t('Enregistrer un parcours')} text={t('Enregistrer')} icon={CircleDot} onClick={openRecorder} />
          <DockButton
            label={t('Mes parcours')}
            text={t('Parcours')}
            icon={FolderOpen}
            active={panel === 'routes'}
            onClick={() => togglePanel('routes')}
          />
          <DockButton label={t('Voyages')} text={t('Voyages')} icon={Luggage} active={panel === 'trips'} onClick={() => togglePanel('trips')} />
        </nav>
      )}

      <Suspense fallback={null}>
        {editing && <RouteEditorPanel />}
        {editing && <EditorMapBar />}
        {recording && <RecordingPanel />}
        {navigating && <NavigationPanel />}
        {quick && <QuickNavSheet />}
        {flying && <FlyoverBar />}
        {panel === 'layers' && <LayersPanel />}
        {panel === 'settings' && <SettingsPanel />}
        {panel === 'routes' && <RoutesPanel />}
        {panel === 'garage' && <GaragePanel />}
        {panel === 'coords' && <CoordsPanel />}
        {panel === 'tools' && <ToolsPanel />}
        {panel === 'stats' && <StatsPanel />}
        {panel === 'live' && <LivePanel />}
        {panel === 'help' && <HelpPanel />}
        {panel === 'feedback' && <FeedbackPanel />}
        {panel === 'safety' && <SafetyPanel />}
        {panel === 'offline' && <OfflinePanel />}
        {safetyAlert && <SafetyAlert />}
        {panel === 'trips' && <TripsPanel />}
        {tripImporting && <TripImportReview />}
        {poiDraft && <PoiEditor />}
        {importing && <ImportReview />}
        {restoring && <BackupReview />}
        {scanning && <QrScanner />}
        {gpsHelp && <GpsHelp />}
      </Suspense>

      <ToastHost />
    </div>
  );
}
