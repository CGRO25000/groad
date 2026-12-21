import type { LngLat } from '@/lib/geo';

export type EventKind = 'rough' | 'steep' | 'narrow' | 'ford' | 'limit' | 'restriction' | 'barrier';

// 1 = à signaler, 2 = demande de l'attention, 3 = sérieux (ou interdit).
export type Level = 1 | 2 | 3;

export interface TraceEvent {
  kind: EventKind;
  level: Level;
  // Position le long du tracé, depuis son départ.
  distanceM: number;
  // 0 pour un point (barrière, gué).
  lengthM: number;
  lngLat: LngLat;
  label: string;
}

// Niveau de difficulté voulu à la création d'un parcours.
export type Difficulty = 'easy' | 'medium' | 'hard';

// Difficulté constatée sur un tracé.
export type Rating = 'easy' | 'medium' | 'hard' | 'extreme';

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Facile', medium: 'Moyen', hard: 'Difficile' };

export const RATING_LABEL: Record<Rating, string> = {
  easy: 'Facile',
  medium: 'Moyen',
  hard: 'Difficile',
  extreme: 'Très difficile',
};

export const RATING_ORDER: Rating[] = ['easy', 'medium', 'hard', 'extreme'];

interface KindInfo {
  label: string;
  // Lettre affichée dans le repère de la carte.
  glyph: string;
  // Les difficultés comptent dans la note ; la réglementation et les obstacles sont listés à part.
  group: 'difficulty' | 'regulation';
}

export const KIND_INFO: Record<EventKind, KindInfo> = {
  steep: { label: 'Pente', glyph: '%', group: 'difficulty' },
  rough: { label: 'Surface difficile', glyph: 'S', group: 'difficulty' },
  narrow: { label: 'Passage étroit', glyph: 'E', group: 'difficulty' },
  ford: { label: 'Gué', glyph: 'G', group: 'difficulty' },
  restriction: { label: 'Accès restreint signalé', glyph: 'R', group: 'regulation' },
  barrier: { label: 'Barrière', glyph: 'B', group: 'regulation' },
  limit: { label: 'Limite de gabarit', glyph: 'L', group: 'regulation' },
};
