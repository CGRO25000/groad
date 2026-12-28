import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { FeedbackKind, Suggestion } from './feedback';

const MAX_ITEMS = 30;

// Brouillon du formulaire : il survit à la fermeture du panneau, pas au rechargement de la page.
export interface Draft {
  kind: FeedbackKind;
  message: string;
  contact: string;
  withTech: boolean;
}

export const EMPTY_DRAFT: Draft = { kind: 'idea', message: '', contact: '', withTech: true };

interface FeedbackState {
  items: Suggestion[];
  draft: Draft;
  add: (item: Suggestion) => void;
  markSent: (id: string, at: number) => void;
  remove: (id: string) => void;
  setDraft: (patch: Partial<Draft>) => void;
  clearDraft: () => void;
}

// Les suggestions sont d'abord gardées sur l'appareil : rien n'est perdu si l'envoi échoue (hors connexion).
export const useFeedbackStore = create<FeedbackState>()(
  persist(
    (set) => ({
      items: [],
      draft: EMPTY_DRAFT,
      add: (item) => set((s) => ({ items: [item, ...s.items.filter((i) => i.id !== item.id)].slice(0, MAX_ITEMS) })),
      markSent: (id, at) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, sentAt: at } : i)) })),
      remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
      setDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
      clearDraft: () => set((s) => ({ draft: { ...EMPTY_DRAFT, kind: s.draft.kind, withTech: s.draft.withTech } })),
    }),
    { name: storageKey('feedback'), version: 1, partialize: (s) => ({ items: s.items }) },
  ),
);

export function newSuggestionId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
