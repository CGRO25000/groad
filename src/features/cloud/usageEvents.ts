import { useUiStore } from '@/app/uiStore';
import { useLiveStore } from '@/features/live/liveStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { platformName } from '@/lib/platform';
import { startTelemetry, track } from './telemetry';

// Relie les statistiques d'usage aux actions de l'application : on écoute les stores, les écrans n'ont rien à appeler.
let opened = false;

export function startUsageEvents(): () => void {
  const stops = [
    startTelemetry(),
    useUiStore.subscribe((s, prev) => {
      if (s.panel && s.panel !== prev.panel) track('panel_open', { panel: s.panel });
    }),
    useQuickNavStore.subscribe((s, prev) => {
      if (s.active && !prev.active) track('quicknav_open');
    }),
    useNavStore.subscribe((s, prev) => {
      if (s.status === prev.status) return;
      if (s.status === 'running') track('nav_start', { activity: s.activity, source: s.source?.kind ?? 'route' });
      else if (s.status === 'arrived') track('nav_arrived', { activity: s.activity });
      else if (prev.status === 'running') track('nav_stop', { activity: prev.activity });
    }),
    useRecorderStore.subscribe((s, prev) => {
      if (s.status === prev.status) return;
      if (s.status === 'recording' && (prev.status === 'idle' || prev.status === 'ready')) track('rec_start', { activity: s.activity });
      else if (s.status === 'idle' && (prev.status === 'recording' || prev.status === 'paused')) track('rec_end', { activity: prev.activity });
    }),
    useTracksStore.subscribe((s, prev) => {
      if (s.loaded && prev.loaded && s.tracks.length > prev.tracks.length) track('track_saved');
    }),
    useRoutesStore.subscribe((s, prev) => {
      if (s.loaded && prev.loaded && s.routes.length > prev.routes.length) track('route_saved');
    }),
    useLiveStore.subscribe((s, prev) => {
      if (s.status === 'live' && prev.status !== 'live') track('live_start');
    }),
  ];
  // Un seul « app_open » par chargement de la page, même si l'interface est remontée (changement de langue).
  if (!opened) {
    opened = true;
    track('app_open', { platform: platformName() });
  }
  return () => stops.forEach((stop) => stop());
}
