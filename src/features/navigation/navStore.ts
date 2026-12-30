import { create } from 'zustand';
import type { Difficulty } from '@/features/analysis/types';
import type { Activity, Route } from '@/features/routes/types';
import type { Avoid } from '@/features/routing/avoid';
import { DEFAULT_TERRAIN } from '@/features/routing/profiles';
import type { Attention } from './attention';
import type { Instruction, NavPath, NavProgress } from './types';

export type NavStatus = 'idle' | 'running' | 'arrived';

export interface NavSource {
  kind: 'route' | 'track';
  id: string;
}

// idle : rien à faire · asking : recalcul proposé · computing : en cours · failed : impossible (message) · dismissed : refusé jusqu'au retour sur le parcours.
export type RerouteStatus = 'idle' | 'asking' | 'computing' | 'failed' | 'dismissed';

export interface RerouteState {
  status: RerouteStatus;
  message: string | null;
  // Recalculs effectués depuis le départ.
  count: number;
}

// Réglages de calcul repris pour les recalculs.
export interface NavProfile {
  terrain: number;
  difficulty: Difficulty;
  // Péages et autoroutes évités ; absent = aucun évitement.
  avoid?: Avoid;
}

interface NavState {
  status: NavStatus;
  source: NavSource | null;
  // Parcours suivi (null pour une trace enregistrée) : sert au road book et aux points d'intérêt.
  route: Route | null;
  name: string;
  activity: Activity;
  profile: NavProfile;
  path: NavPath | null;
  instructions: Instruction[];
  // Passages à signaler sur le tracé suivi.
  attention: Attention[];
  // null tant qu'aucune position n'a été reçue.
  progress: NavProgress | null;
  // Plus grande distance atteinte sur le tracé : sert à détecter l'arrivée sans la confondre avec le départ d'une boucle.
  maxDistanceM: number;
  offRoute: boolean;
  // Indice de la prochaine indication dans `instructions`.
  nextIndex: number;
  startedAt: number | null;
  // Vitesse moyenne lissée (m/s) pour estimer l'heure d'arrivée.
  speedMs: number | null;
  voiceMuted: boolean;
  // Road book affiché à côté de la carte (la mise en page des boutons de la carte en tient compte).
  bookOpen: boolean;
  // Feuille réduite à une barre (téléphone) pour laisser le maximum de carte ; réduite d'office au départ sur un petit écran.
  sheetCollapsed: boolean;
  reroute: RerouteState;

  begin: (args: {
    source: NavSource;
    route: Route | null;
    name: string;
    activity: Activity;
    profile: NavProfile;
    path: NavPath;
    instructions: Instruction[];
    attention: Attention[];
  }) => void;
  update: (patch: Partial<Pick<NavState, 'progress' | 'maxDistanceM' | 'offRoute' | 'nextIndex' | 'speedMs' | 'status'>>) => void;
  // Remplace le tracé suivi (recalcul) : la progression repart de zéro sur le nouveau tracé.
  replacePath: (path: NavPath, instructions: Instruction[], attention: Attention[]) => void;
  setReroute: (patch: Partial<RerouteState>) => void;
  setVoiceMuted: (voiceMuted: boolean) => void;
  setBookOpen: (bookOpen: boolean) => void;
  setSheetCollapsed: (sheetCollapsed: boolean) => void;
  reset: () => void;
}

const isPhone = (): boolean => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

const blank = {
  status: 'idle' as NavStatus,
  source: null,
  route: null,
  name: '',
  activity: '4x4' as Activity,
  profile: { terrain: DEFAULT_TERRAIN, difficulty: 'medium' } as NavProfile,
  path: null,
  instructions: [] as Instruction[],
  attention: [] as Attention[],
  progress: null,
  maxDistanceM: 0,
  offRoute: false,
  nextIndex: 1,
  startedAt: null,
  speedMs: null,
  voiceMuted: false,
  bookOpen: false,
  sheetCollapsed: false,
  reroute: { status: 'idle', message: null, count: 0 } as RerouteState,
};

export const useNavStore = create<NavState>()((set) => ({
  ...blank,
  begin: ({ source, route, name, activity, profile, path, instructions, attention }) =>
    set({ ...blank, status: 'running', source, route, name, activity, profile, path, instructions, attention, startedAt: Date.now(), sheetCollapsed: isPhone() }),
  update: (patch) => set(patch),
  replacePath: (path, instructions, attention) =>
    set((s) => ({
      path,
      instructions,
      attention,
      progress: null,
      maxDistanceM: 0,
      offRoute: false,
      nextIndex: 1,
      reroute: { status: 'idle', message: null, count: s.reroute.count + 1 },
    })),
  setReroute: (patch) => set((s) => ({ reroute: { ...s.reroute, ...patch } })),
  setVoiceMuted: (voiceMuted) => set({ voiceMuted }),
  setBookOpen: (bookOpen) => set((s) => ({ bookOpen, sheetCollapsed: bookOpen ? false : s.sheetCollapsed })),
  setSheetCollapsed: (sheetCollapsed) => set((s) => ({ sheetCollapsed, bookOpen: sheetCollapsed ? false : s.bookOpen })),
  reset: () => set({ ...blank }),
}));
