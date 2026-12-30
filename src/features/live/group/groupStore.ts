import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { LiveSnapshot } from '../liveCore';

export interface Member {
  id: string;
  // Nom donné par l'utilisateur ; vide : le nom du partage, à défaut « Membre n ».
  label: string;
}

export const MEMBER_COLORS = ['#e11d48', '#7c3aed', '#059669', '#d97706', '#0891b2', '#db2777', '#65a30d', '#2563eb', '#ea580c', '#0d9488'];

interface GroupState {
  members: Member[];
  // Dernier état connu de chaque membre : null pour un partage terminé ou inconnu.
  snapshots: Record<string, LiveSnapshot | null>;
  // Heure locale de la dernière lecture réussie.
  fetchedAt: number;
  error: string | null;
  add: (ids: string[]) => number;
  remove: (id: string) => void;
  rename: (id: string, label: string) => void;
  clear: () => void;
  setResult: (snapshots: Record<string, LiveSnapshot | null>, fetchedAt: number) => void;
  setError: (error: string | null) => void;
}

export const useGroupStore = create<GroupState>()(
  persist(
    (set, get) => ({
      members: [],
      snapshots: {},
      fetchedAt: 0,
      error: null,
      // Renvoie le nombre de membres réellement ajoutés (les identifiants déjà suivis sont ignorés).
      add: (ids) => {
        const known = new Set(get().members.map((m) => m.id));
        const fresh = ids.filter((id) => !known.has(id));
        if (fresh.length > 0) set((s) => ({ members: [...s.members, ...fresh.map((id) => ({ id, label: '' }))].slice(0, 10) }));
        return fresh.length;
      },
      remove: (id) =>
        set((s) => {
          const { [id]: _gone, ...snapshots } = s.snapshots;
          return { members: s.members.filter((m) => m.id !== id), snapshots };
        }),
      rename: (id, label) => set((s) => ({ members: s.members.map((m) => (m.id === id ? { ...m, label: label.slice(0, 40) } : m)) })),
      clear: () => set({ members: [], snapshots: {}, error: null }),
      setResult: (snapshots, fetchedAt) => set({ snapshots, fetchedAt, error: null }),
      setError: (error) => set({ error }),
    }),
    {
      name: storageKey('group'),
      version: 1,
      partialize: (s) => ({ members: s.members }),
    },
  ),
);

export const memberName = (member: Member, snapshot: LiveSnapshot | null | undefined, index: number): string =>
  member.label.trim() || snapshot?.name || `Membre ${index + 1}`;
