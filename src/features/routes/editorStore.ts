import { create } from 'zustand';
import type { Difficulty } from '@/features/analysis/types';
import type { LngLat } from '@/lib/geo';
import type { Poi } from '@/features/poi/poi';
import { derivePath, legsFromRoute, pointKey } from '@/features/routing/path';
import { normalizeAvoid, type Avoid } from '@/features/routing/avoid';
import { DEFAULT_TERRAIN, profileKey, snapTerrain } from '@/features/routing/profiles';
import { EMPTY_PATH, type LegEntry, type PathInfo } from '@/features/routing/types';
import { defaultActivity, defaultAvoid } from './defaults';
import { newId } from './routesStore';
import { labelsFromSteps, stepIndexes } from './steps';
import type { Activity, EditorDraft, Route } from './types';

interface Snapshot {
  points: LngLat[];
  closed: boolean;
}

export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface EditorProfile {
  status: ProfileStatus;
  // Tracé (PathInfo.signature) pour lequel ele a été calculé.
  signature: string;
  stepM: number;
  ele: number[];
}

export type Endpoint = 'start' | 'end';

const HISTORY_LIMIT = 100;
const EMPTY_PROFILE: EditorProfile = { status: 'idle', signature: '', stepM: 0, ele: [] };

interface EditorState {
  active: boolean;
  routeId: string | null;
  createdAt: number | null;
  name: string;
  activity: Activity;
  // Points posés par l'utilisateur : départ, étapes, arrivée. Le tracé entre eux est calculé par le moteur.
  points: LngLat[];
  closed: boolean;
  // Arrivée choisie avant le départ (recherche d'adresse) : ajoutée dès que le départ existe.
  pendingEnd: LngLat | null;
  // Libellés (adresse, « Ma position »…) par position, voir pointKey.
  labels: Record<string, string>;
  // Préférence terrain en % (0 = routes, 100 = pistes).
  terrain: number;
  // Niveau de difficulté voulu : règle l'évitement des passages dégradés (véhicules à moteur) et sert de repère pour les signaler.
  difficulty: Difficulty;
  // Péages et autoroutes évités (véhicules à moteur) ; {} = rien d'évité.
  avoid: Avoid;
  // Points d'intérêt ajoutés pendant la création.
  pois: Poi[];
  // Tronçons calculés par le moteur, par clé (voir legKey).
  legs: Record<string, LegEntry>;
  // Tracé résultant, recalculé à chaque modification.
  path: PathInfo;
  routingError: string | null;
  selected: number | null;
  // Viseur : repère au centre de la carte pour poser ou déplacer un point sans que le doigt le cache.
  aiming: boolean;
  past: Snapshot[];
  future: Snapshot[];
  dirty: boolean;
  profile: EditorProfile;
  // Point du tracé survolé dans le profil d'altitude.
  cursor: LngLat | null;

  start: () => void;
  startFrom: (route: Route) => void;
  restore: (draft: EditorDraft) => void;
  close: () => void;
  setName: (name: string) => void;
  setActivity: (activity: Activity) => void;
  setTerrain: (terrain: number) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setAvoid: (avoid: Avoid) => void;
  addPoi: (poi: Omit<Poi, 'id'>) => void;
  removePoi: (id: string) => void;
  select: (index: number | null) => void;
  addPoint: (point: LngLat) => void;
  insertPoint: (index: number, point: LngLat) => void;
  // Ajoute une étape juste avant l'arrivée (ou avant le retour au départ sur une boucle), avec son nom.
  addStep: (point: LngLat, label?: string) => void;
  // Déplace une étape (indice dans points) d'un rang vers le départ (-1) ou vers l'arrivée (+1).
  moveStep: (index: number, delta: -1 | 1) => void;
  setEndpoint: (which: Endpoint, point: LngLat, label?: string) => void;
  clearEndpoint: (which: Endpoint) => void;
  beginMove: () => void;
  movePoint: (index: number, point: LngLat) => void;
  // Déplace un point d'un coup (annulable) : le viseur y place le point sélectionné.
  relocatePoint: (index: number, point: LngLat) => void;
  setAiming: (aiming: boolean) => void;
  removePoint: (index: number) => void;
  // Remplace tout le tracé (boucle générée) ; annulable.
  replacePoints: (points: LngLat[], closed: boolean) => void;
  reverse: () => void;
  toggleClosed: () => void;
  clear: () => void;
  undo: () => void;
  redo: () => void;
  setLeg: (key: string, entry: LegEntry) => void;
  clearFailed: () => void;
  setRoutingError: (message: string | null) => void;
  setProfile: (profile: EditorProfile) => void;
  setCursor: (cursor: LngLat | null) => void;
}

const fresh = {
  active: true,
  routeId: null,
  createdAt: null,
  name: '',
  activity: '4x4' as Activity,
  points: [] as LngLat[],
  closed: false,
  pendingEnd: null,
  labels: {} as Record<string, string>,
  terrain: DEFAULT_TERRAIN,
  difficulty: 'medium' as Difficulty,
  avoid: {} as Avoid,
  pois: [] as Poi[],
  legs: {} as Record<string, LegEntry>,
  path: EMPTY_PATH,
  routingError: null,
  selected: null,
  aiming: false,
  past: [] as Snapshot[],
  future: [] as Snapshot[],
  dirty: false,
  profile: EMPTY_PROFILE,
  cursor: null,
};

const PATH_INPUTS = ['points', 'closed', 'activity', 'terrain', 'difficulty', 'avoid', 'legs'] as const;

const pathOf = (s: Pick<EditorState, 'points' | 'closed' | 'activity' | 'terrain' | 'difficulty' | 'avoid' | 'legs'>): PathInfo =>
  derivePath({ points: s.points, closed: s.closed, engine: profileKey(s.activity, s.terrain, s.difficulty, s.avoid), legs: s.legs });

export const useEditorStore = create<EditorState>()((rawSet, get) => {
  // Toute modification d'une donnée du tracé recalcule le tracé dérivé.
  const set = (partial: Partial<EditorState>) =>
    rawSet((state) => {
      if (!PATH_INPUTS.some((key) => key in partial)) return partial;
      return { ...partial, path: pathOf({ ...state, ...partial }) };
    });

  // Enregistre l'état courant pour l'annulation, puis applique la modification.
  const edit = (next: Partial<Snapshot>, selected: number | null | undefined = undefined) => {
    const { points, closed, past } = get();
    set({
      ...next,
      ...(selected !== undefined ? { selected } : {}),
      past: [...past, { points, closed }].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
    });
  };

  return {
    ...fresh,
    active: false,

    start: () => set({ ...fresh, activity: defaultActivity(), avoid: defaultAvoid() }),
    startFrom: (route) => {
      const terrain = snapTerrain(route.terrain ?? DEFAULT_TERRAIN);
      const difficulty = route.difficulty ?? 'medium';
      const avoid = normalizeAvoid(route.avoid);
      const legs = legsFromRoute(route);
      const path = pathOf({ points: route.points, closed: route.closed, activity: route.activity, terrain, difficulty, avoid, legs });
      set({
        ...fresh,
        routeId: route.id,
        createdAt: route.createdAt,
        name: route.name,
        activity: route.activity,
        points: route.points,
        closed: route.closed,
        terrain,
        difficulty,
        avoid,
        legs,
        pois: route.pois ?? [],
        labels: labelsFromSteps(route.points, route.closed, route.stepNames),
        profile: route.profile
          ? { status: 'ready', signature: path.signature, stepM: route.profile.stepM, ele: route.profile.ele }
          : EMPTY_PROFILE,
      });
    },
    restore: (draft) =>
      set({
        ...fresh,
        routeId: draft.routeId,
        createdAt: draft.createdAt,
        name: draft.name,
        activity: draft.activity,
        points: draft.points,
        closed: draft.closed,
        labels: draft.labels ?? {},
        pendingEnd: draft.pendingEnd ?? null,
        terrain: snapTerrain(draft.terrain ?? DEFAULT_TERRAIN),
        difficulty: draft.difficulty ?? 'medium',
        avoid: normalizeAvoid(draft.avoid),
        pois: draft.pois ?? [],
        dirty: true,
      }),
    close: () => set({ ...fresh, active: false }),

    setName: (name) => set({ name, dirty: true }),
    setActivity: (activity) => set({ activity, dirty: true }),
    setTerrain: (terrain) => set({ terrain: snapTerrain(terrain), dirty: true }),
    setDifficulty: (difficulty) => set({ difficulty, dirty: true }),
    setAvoid: (avoid) => set({ avoid: normalizeAvoid(avoid), dirty: true }),
    addPoi: (poi) => set({ pois: [...get().pois, { ...poi, id: newId() }], dirty: true }),
    removePoi: (id) => set({ pois: get().pois.filter((p) => p.id !== id), dirty: true }),
    select: (selected) => set({ selected }),

    addPoint: (point) => {
      const { points, pendingEnd } = get();
      if (points.length === 0 && pendingEnd) {
        edit({ points: [point, pendingEnd] }, null);
        set({ pendingEnd: null });
      } else {
        edit({ points: [...points, point] }, null);
      }
    },
    insertPoint: (index, point) => {
      const { points } = get();
      edit({ points: [...points.slice(0, index), point, ...points.slice(index)] }, index);
    },
    addStep: (point, label) => {
      const { points, closed, labels } = get();
      if (points.length < 2) return;
      if (label) set({ labels: { ...labels, [pointKey(point)]: label } });
      const index = closed ? points.length : points.length - 1;
      edit({ points: [...points.slice(0, index), point, ...points.slice(index)] }, index);
    },
    moveStep: (index, delta) => {
      const { points, closed } = get();
      const steps = stepIndexes(points.length, closed);
      const target = index + delta;
      if (!steps.includes(index) || !steps.includes(target)) return;
      const next = [...points];
      [next[index], next[target]] = [next[target], next[index]];
      edit({ points: next }, target);
    },
    setEndpoint: (which, point, label) => {
      const { points, pendingEnd, labels } = get();
      if (label) set({ labels: { ...labels, [pointKey(point)]: label } });
      if (which === 'start') {
        if (points.length === 0) {
          edit({ points: pendingEnd ? [point, pendingEnd] : [point] }, null);
          set({ pendingEnd: null });
        } else {
          edit({ points: [point, ...points.slice(1)] }, null);
        }
      } else if (points.length === 0) {
        set({ pendingEnd: point, dirty: true });
      } else if (points.length === 1) {
        edit({ points: [points[0], point] }, null);
      } else {
        edit({ points: [...points.slice(0, -1), point] }, null);
      }
    },
    clearEndpoint: (which) => {
      const { points, pendingEnd, removePoint } = get();
      if (which === 'start') {
        if (points.length > 0) removePoint(0);
      } else if (pendingEnd) {
        set({ pendingEnd: null });
      } else if (points.length >= 2) {
        removePoint(points.length - 1);
      }
    },
    beginMove: () => edit({}),
    movePoint: (index, point) => set({ points: get().points.map((p, i) => (i === index ? point : p)) }),
    relocatePoint: (index, point) => edit({ points: get().points.map((p, i) => (i === index ? point : p)) }, index),
    setAiming: (aiming) => set({ aiming }),
    removePoint: (index) => {
      const points = get().points.filter((_, i) => i !== index);
      edit({ points, closed: points.length >= 3 ? get().closed : false }, null);
    },
    reverse: () => edit({ points: [...get().points].reverse() }, null),
    replacePoints: (points, closed) => edit({ points, closed }, null),
    toggleClosed: () => {
      const { points, closed } = get();
      if (points.length >= 3) edit({ closed: !closed });
    },
    clear: () => {
      edit({ points: [], closed: false }, null);
      set({ pendingEnd: null });
    },

    undo: () => {
      const { past, future, points, closed } = get();
      const previous = past.at(-1);
      if (!previous) return;
      set({ ...previous, past: past.slice(0, -1), future: [{ points, closed }, ...future], selected: null, dirty: true });
    },
    redo: () => {
      const { past, future, points, closed } = get();
      const [next, ...rest] = future;
      if (!next) return;
      set({ ...next, past: [...past, { points, closed }], future: rest, selected: null, dirty: true });
    },

    setLeg: (key, entry) => set({ legs: { ...get().legs, [key]: entry } }),
    clearFailed: () => {
      const legs = Object.fromEntries(Object.entries(get().legs).filter(([, entry]) => entry !== 'failed'));
      set({ legs, routingError: null });
    },
    setRoutingError: (routingError) => set({ routingError }),

    setProfile: (profile) => set({ profile }),
    setCursor: (cursor) => set({ cursor }),
  };
});
