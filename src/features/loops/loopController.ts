import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { pathLengthM } from '@/features/routes/geometry';
import { useEditorStore } from '@/features/routes/editorStore';
import type { LngLat } from '@/lib/geo';
import { adjustFactor, clampLoopKm, DEFAULT_FACTOR, isCloseEnough, loopWaypoints, pointsFor } from './loopPlan';

// idle : rien en cours · working : boucle en cours de calcul · done : boucle calculée
type LoopStatus = 'idle' | 'working' | 'done';

interface LoopState {
  status: LoopStatus;
  actualM: number | null;
  message: string | null;
}

export const useLoopStore = create<LoopState>()(() => ({ status: 'idle', actualM: null, message: null }));

const MAX_SCALE_TRIES = 7;
const MAX_RETRIES = 3;
const RETRY_TURN_DEG = 75;
const VARIANT_TURN_DEG = 70;
// Quand les ajustements de taille n'aboutissent pas, la boucle change de direction tous les n essais.
const TURN_EVERY_TRIES = 3;
const TURN_DEG = 120;
// Au-delà de cet écart, on le dit à l'utilisateur.
const WARN_TOLERANCE = 0.25;

interface Job {
  targetM: number;
  bearing: number;
  factor: number;
  tries: number;
  retries: number;
  // Les points posés par ce calcul : une modification à la main l'interrompt.
  points: LngLat[];
  // Meilleur essai jusque-là : c'est lui qui reste si aucun n'atteint la longueur voulue.
  best: { points: LngLat[]; actualM: number } | null;
}

let job: Job | null = null;
// Paramètres de la dernière boucle calculée, pour en proposer une autre dans le même secteur.
let last: { km: number; bearing: number; factor: number } | null = null;
let unsubscribe: (() => void) | null = null;

const set = useLoopStore.setState;

function stop() {
  unsubscribe?.();
  unsubscribe = null;
  job = null;
}

function apply(start: LngLat) {
  if (!job) return;
  job.points = loopWaypoints(start, job.targetM, job.bearing, job.factor, pointsFor(job.targetM));
  useEditorStore.getState().replacePoints(job.points, true);
}

function finish(actualM: number, message: string | null = null) {
  if (job) last = { km: job.targetM / 1000, bearing: job.bearing, factor: job.factor };
  stop();
  set({ status: 'done', actualM, message });
}

// Une fois tous les tronçons calculés, compare la longueur obtenue à celle voulue et resserre ou élargit la boucle.
function check(state: ReturnType<typeof useEditorStore.getState>) {
  if (!job) return;
  if (!state.active || state.points !== job.points) {
    stop();
    set({ status: 'idle', message: null });
    return;
  }
  const { path } = state;
  if (path.pending > 0) return;

  if (path.failed > 0) {
    if (job.retries >= MAX_RETRIES) {
      const start = job.points[0];
      stop();
      useEditorStore.getState().replacePoints([start], false);
      set({ status: 'idle', actualM: null, message: 'Aucune boucle possible ici : essayez une autre longueur ou un autre départ.' });
      return;
    }
    job.retries++;
    job.bearing = (job.bearing + RETRY_TURN_DEG) % 360;
    apply(job.points[0]);
    return;
  }

  if (path.segments.length === 0 || !path.segments.every((s) => s.state === 'routed')) return;
  const actualM = pathLengthM(path.coords);
  if (!job.best || Math.abs(actualM - job.targetM) < Math.abs(job.best.actualM - job.targetM)) {
    job.best = { points: job.points, actualM };
  }
  if (isCloseEnough(actualM, job.targetM)) {
    finish(actualM);
  } else if (job.tries >= MAX_SCALE_TRIES) {
    settleOnBest();
  } else {
    job.tries++;
    job.factor = adjustFactor(job.factor, actualM, job.targetM);
    if (job.tries % TURN_EVERY_TRIES === 0) job.bearing = (job.bearing + TURN_DEG) % 360;
    apply(job.points[0]);
  }
}

// Aucun essai n'a atteint la longueur voulue : on garde le plus proche, et on le dit s'il en reste trop éloigné.
function settleOnBest() {
  if (!job?.best) return;
  const { points, actualM } = job.best;
  const target = job.targetM;
  const far = Math.abs(actualM - target) > target * WARN_TOLERANCE;
  finish(actualM, far ? `Meilleure boucle trouvée : ${(actualM / 1000).toFixed(1)} km pour ${(target / 1000).toFixed(0)} km demandés. Essayez « Autre » ou un autre départ.` : null);
  useEditorStore.getState().replacePoints(points, true);
}

function begin(start: LngLat, km: number, bearing: number, factor: number) {
  stop();
  job = { targetM: clampLoopKm(km) * 1000, bearing, factor, tries: 0, retries: 0, points: [], best: null };
  set({ status: 'working', actualM: null, message: null });
  apply(start);
  unsubscribe = useEditorStore.subscribe(check);
}

let waitingForFix: (() => void) | null = null;

// Boucle de km kilomètres autour du départ choisi, ou de la position actuelle s'il n'y en a pas.
export function generateLoop(km: number): void {
  waitingForFix?.();
  waitingForFix = null;
  const editor = useEditorStore.getState();
  const start = editor.points[0];
  if (start) {
    begin(start, km, Math.random() * 360, DEFAULT_FACTOR);
    return;
  }

  const fix = useGpsStore.getState().fix;
  if (fix) {
    const here: LngLat = [fix.lng, fix.lat];
    editor.setEndpoint('start', here, 'Ma position');
    begin(here, km, Math.random() * 360, DEFAULT_FACTOR);
    return;
  }

  // Sans départ ni position, on attend le premier signal GPS.
  const gps = useGpsStore.getState().status;
  if (gps === 'denied' || gps === 'unavailable') {
    useToastStore.getState().push({ kind: 'error', message: 'Choisissez un départ : la position est indisponible.' });
    return;
  }
  if (gps === 'off') startGps();
  set({ status: 'working', message: null, actualM: null });
  const unsubscribeFix = useGpsStore.subscribe((s) => {
    if (s.fix || s.status === 'denied' || s.status === 'unavailable') {
      waitingForFix?.();
      waitingForFix = null;
      if (s.fix) generateLoop(km);
      else set({ status: 'idle' });
    }
  });
  waitingForFix = unsubscribeFix;
}

// Une autre boucle de même longueur, dans une autre direction.
export function otherLoop(): void {
  const start = useEditorStore.getState().points[0];
  if (!start || !last) return;
  begin(start, last.km, (last.bearing + VARIANT_TURN_DEG) % 360, last.factor);
}

export const canVary = (): boolean => last !== null;
