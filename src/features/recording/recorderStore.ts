import { create } from 'zustand';
import type { Activity } from '@/features/routes/types';
import type { RecordingDraft, TrackPoint } from './types';

export type RecorderStatus = 'idle' | 'ready' | 'recording' | 'paused';

interface RecorderState {
  // idle: rien · ready: panneau ouvert, en attente du départ · recording · paused
  status: RecorderStatus;
  activity: Activity;
  // Modifiés en place (une trace compte vite des dizaines de milliers de points) : `count` déclenche les rendus.
  points: TrackPoint[];
  breaks: number[];
  count: number;
  distanceM: number;
  startedAt: number | null;
  // Temps d'enregistrement actif cumulé, hors pauses ; activeSince = début de la période en cours.
  activeMs: number;
  activeSince: number | null;
  // La prochaine position retenue ouvre un nouveau tronçon (reprise après pause ou récupération).
  needBreak: boolean;

  open: () => void;
  cancel: () => void;
  setActivity: (activity: Activity) => void;
  begin: () => void;
  pause: () => void;
  resume: () => void;
  append: (point: TrackPoint, addedM: number, newSegment: boolean) => void;
  restore: (draft: RecordingDraft) => void;
  reset: () => void;
}

export const elapsedMs = (s: Pick<RecorderState, 'activeMs' | 'activeSince'>, now: number): number =>
  s.activeMs + (s.activeSince === null ? 0 : now - s.activeSince);

const blank = {
  points: [] as TrackPoint[],
  breaks: [] as number[],
  count: 0,
  distanceM: 0,
  startedAt: null,
  activeMs: 0,
  activeSince: null,
  needBreak: false,
};

export const useRecorderStore = create<RecorderState>()((set, get) => ({
  status: 'idle',
  activity: '4x4',
  ...blank,

  open: () => {
    if (get().status === 'idle') set({ status: 'ready' });
  },
  cancel: () => {
    if (get().status === 'ready') set({ status: 'idle' });
  },
  setActivity: (activity) => set({ activity }),

  begin: () => set({ ...blank, points: [], breaks: [], status: 'recording', startedAt: Date.now(), activeSince: Date.now() }),
  pause: () => {
    const s = get();
    if (s.status !== 'recording') return;
    set({ status: 'paused', activeMs: elapsedMs(s, Date.now()), activeSince: null });
  },
  resume: () => {
    if (get().status !== 'paused') return;
    set({ status: 'recording', activeSince: Date.now(), needBreak: true });
  },

  append: (point, addedM, newSegment) => {
    const s = get();
    if (s.points.length > 0 && (newSegment || s.needBreak)) s.breaks.push(s.points.length);
    s.points.push(point);
    set({ count: s.points.length, distanceM: s.distanceM + addedM, needBreak: false });
  },

  restore: (draft) =>
    set({
      ...blank,
      status: 'paused',
      activity: draft.activity,
      points: draft.points,
      breaks: draft.breaks,
      count: draft.points.length,
      distanceM: draft.distanceM,
      startedAt: draft.startedAt,
      activeMs: draft.activeMs,
      needBreak: true,
    }),

  reset: () => set({ ...blank, points: [], breaks: [], status: 'idle' }),
}));
