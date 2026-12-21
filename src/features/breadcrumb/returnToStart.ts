import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { startNavigation } from '@/features/navigation/navController';
import { useNavStore } from '@/features/navigation/navStore';
import { finishRecording } from '@/features/recording/recorder';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { defaultActivity } from '@/features/routes/defaults';
import { MIN_RETURN_M } from './breadcrumb';
import { useBreadcrumbStore } from './breadcrumbStore';
import { buildReturnTrack, sourceFrom, type ReturnSource } from './returnPath';

export function returnSource(): ReturnSource | null {
  const rec = useRecorderStore.getState();
  const active = rec.status === 'recording' || rec.status === 'paused';
  return sourceFrom({ points: rec.points, breaks: rec.breaks, active, distanceM: rec.distanceM }, useBreadcrumbStore.getState().trail);
}

const info = (message: string) => useToastStore.getState().push({ kind: 'info', message });

export async function startReturnToStart(): Promise<boolean> {
  if (useNavStore.getState().status !== 'idle') {
    info("Arrêtez d'abord la navigation en cours.");
    return false;
  }
  const source = returnSource();
  if (!source) {
    info(`Pas encore de chemin à reprendre : le retour demande au moins ${MIN_RETURN_M} m parcourus avec le GPS actif.`);
    return false;
  }
  const activity = source.recording ? useRecorderStore.getState().activity : defaultActivity();
  if (source.recording) {
    if (!window.confirm('Terminer et enregistrer la trace en cours, puis être guidé de retour par le même chemin ?')) return false;
    if (!(await finishRecording(''))) return false;
  }
  const started = startNavigation({ kind: 'track', track: buildReturnTrack(source.points, activity, Date.now()) });
  // Le guidage suit les positions : sans signal, il attend le premier.
  if (started && !useGpsStore.getState().fix) info('Retour démarré : le guidage commencera dès que le GPS aura trouvé votre position.');
  return started;
}
