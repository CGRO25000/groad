import { busyReason } from '@/app/modes';
import { useToastStore } from '@/components/toastStore';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import { newIdentity } from '@/features/identity/assign';
import { DEFAULT_FILTER, evaluateFix } from '@/features/gps/filter';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { newId } from '@/features/routes/routesStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { useGarageStore } from '@/features/garage/garageStore';
import { vehicleIdFor } from '@/features/stats/stats';
import { elapsedMs, useRecorderStore } from './recorderStore';
import { computeTrackStats, trackLines } from './stats';
import { useTracksStore } from './tracksStore';
import type { Track } from './types';

const DRAFT_KEY = 'current';
const PERSIST_EVERY_MS = 8000;
// Sans aucune position pendant cette durée (écran verrouillé, tunnel…), la trace est coupée plutôt que reliée en ligne droite.
const GAP_MS = 60_000;
const loadDb = () => import('@/db/db');

const recorder = useRecorderStore;

export function defaultTrackName(timestamp: number): string {
  const d = new Date(timestamp);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `Sortie du ${d.toLocaleDateString('fr-FR')} à ${time}`;
}

// --- Réception des positions -------------------------------------------------------------------------------------

let lastAccepted: Fix | null = null;
let lastFixTimestamp = 0;

function onFix(fix: Fix) {
  const state = recorder.getState();
  if (state.status !== 'recording') return;

  const gap = lastFixTimestamp > 0 && fix.timestamp - lastFixTimestamp > GAP_MS;
  lastFixTimestamp = fix.timestamp;
  if (gap) lastAccepted = null;

  const minMoveM = useSettingsStore.getState().recordStepM;
  const decision = evaluateFix(lastAccepted, fix, { ...DEFAULT_FILTER, minMoveM });
  if (!decision.accepted) return;

  state.append([fix.lng, fix.lat, fix.altitude, fix.timestamp], decision.distanceM, gap);
  lastAccepted = fix;
}

function ensureGps() {
  const { status, follow, setFollow } = useGpsStore.getState();
  if (status === 'off' || status === 'denied' || status === 'unavailable') startGps();
  if (follow === 'off') setFollow('follow');
}

// --- Actions -------------------------------------------------------------------------------------------------------

export function openRecorder(): void {
  const busy = busyReason('recording');
  if (busy) {
    useToastStore.getState().push({ kind: 'info', message: busy });
    return;
  }
  recorder.getState().open();
}

export function startRecording(): void {
  lastAccepted = null;
  lastFixTimestamp = 0;
  recorder.getState().begin();
  ensureGps();
}

export function pauseRecording(): void {
  recorder.getState().pause();
}

export function resumeRecording(): void {
  lastAccepted = null;
  lastFixTimestamp = 0;
  recorder.getState().resume();
  ensureGps();
}

export function discardRecording(): void {
  recorder.getState().reset();
}

export async function finishRecording(name: string): Promise<boolean> {
  const state = recorder.getState();
  if (state.points.length < 2) {
    useToastStore.getState().push({
      kind: 'error',
      message: 'Trace trop courte pour être enregistrée : continuez à rouler, ou abandonnez-la.',
    });
    return false;
  }

  const now = Date.now();
  const points = state.points.slice();
  const breaks = state.breaks.slice();
  const startedAt = state.startedAt ?? points[0][3];
  const track: Track = {
    id: newId(),
    name: name.trim() || defaultTrackName(startedAt),
    activity: state.activity,
    vehicleId: vehicleIdFor(useGarageStore.getState().vehicles, useGarageStore.getState().activeId, state.activity),
    points,
    breaks,
    stats: computeTrackStats(points, breaks),
    identity: newIdentity(),
    startedAt,
    createdAt: now,
    updatedAt: now,
  };

  if (!(await useTracksStore.getState().save(track))) return false;
  recorder.getState().reset();
  useToastStore.getState().push({ kind: 'success', message: `« ${track.name} » enregistré dans Mes parcours.` });
  showTrack(track);
  return true;
}

// Affiche cette trace seule sur la carte et la cadre.
export function showTrack(track: Track): void {
  useDisplayStore.getState().show('track', track.id);
  fitPoints(trackLines(track.points, track.breaks).flat());
}

export function toggleTrackDisplay(track: Track): void {
  if (isShown(useDisplayStore.getState().shown, 'track', track.id)) useDisplayStore.getState().hide();
  else showTrack(track);
}

// --- Sauvegarde continue -------------------------------------------------------------------------------------------

async function persist(): Promise<void> {
  const s = recorder.getState();
  try {
    const { db } = await loadDb();
    if ((s.status === 'recording' || s.status === 'paused') && s.points.length > 0 && s.startedAt !== null) {
      await db.recordings.put({
        key: DRAFT_KEY,
        updatedAt: Date.now(),
        activity: s.activity,
        points: s.points,
        breaks: s.breaks,
        startedAt: s.startedAt,
        activeMs: elapsedMs(s, Date.now()),
        distanceM: s.distanceM,
      });
    } else if (s.status === 'idle') {
      await db.recordings.delete(DRAFT_KEY);
    }
  } catch {
    // La sauvegarde est une sécurité : un échec ne doit pas interrompre l'enregistrement.
  }
}

let started: Promise<void> | undefined;

// Charge les traces, récupère un enregistrement interrompu et relie le GPS au recorder.
export function bootRecorder(): Promise<void> {
  return (started ??= run());
}

async function run(): Promise<void> {
  await useTracksStore.getState().load();

  try {
    const { db } = await loadDb();
    const draft = await db.recordings.get(DRAFT_KEY);
    if (draft && draft.points.length > 0 && recorder.getState().status === 'idle') {
      recorder.getState().restore(draft);
      useToastStore.getState().push({
        kind: 'info',
        message: 'Enregistrement interrompu récupéré : reprenez-le ou terminez-le.',
      });
    }
  } catch {
    // Pas d'enregistrement à récupérer.
  }

  useGpsStore.subscribe((s, prev) => {
    if (s.fix && s.fix !== prev.fix) onFix(s.fix);
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (immediate: boolean) => {
    if (immediate) {
      clearTimeout(timer);
      timer = undefined;
      void persist();
    } else if (timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        void persist();
      }, PERSIST_EVERY_MS);
    }
  };
  recorder.subscribe((s, prev) => {
    if (s.status !== prev.status) schedule(true);
    else if (s.count !== prev.count) schedule(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') schedule(true);
  });
}
