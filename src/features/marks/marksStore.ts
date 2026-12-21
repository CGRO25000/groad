import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import type { Mark } from './marks';

const loadDb = () => import('@/db/db');

interface MarksState {
  marks: Mark[];
  loaded: boolean;
  // Repère ouvert dans sa fiche.
  focusId: string | null;
  load: () => Promise<void>;
  add: (mark: Mark) => Promise<void>;
  update: (id: string, patch: Partial<Omit<Mark, 'id'>>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  focus: (id: string | null) => void;
}

const fail = (message: string) => useToastStore.getState().push({ kind: 'error', message });

export const useMarksStore = create<MarksState>()((set, get) => ({
  marks: [],
  loaded: false,
  focusId: null,

  load: async () => {
    try {
      const { db } = await loadDb();
      const marks = await db.marks.orderBy('at').toArray();
      // Un repère posé pendant le chargement ne doit pas disparaître.
      set((s) => ({ marks: [...marks, ...s.marks.filter((m) => !marks.some((k) => k.id === m.id))], loaded: true }));
    } catch {
      set({ loaded: true });
      fail('Impossible de lire les repères enregistrés sur l’appareil.');
    }
  },

  // Le repère s'affiche tout de suite ; l'écriture suit.
  add: async (mark) => {
    set((s) => ({ marks: [...s.marks, mark] }));
    try {
      const { db, requestPersistentStorage } = await loadDb();
      await db.marks.put(mark);
      requestPersistentStorage();
    } catch {
      set((s) => ({ marks: s.marks.filter((m) => m.id !== mark.id), focusId: s.focusId === mark.id ? null : s.focusId }));
      fail('Impossible d’enregistrer ce repère : espace de stockage insuffisant ?');
    }
  },

  update: async (id, patch) => {
    const current = get().marks.find((m) => m.id === id);
    if (!current) return;
    const next: Mark = { ...current, ...patch };
    set((s) => ({ marks: s.marks.map((m) => (m.id === id ? next : m)) }));
    try {
      const { db } = await loadDb();
      await db.marks.put(next);
    } catch {
      fail('Impossible d’enregistrer la modification du repère.');
    }
  },

  remove: async (id) => {
    set((s) => ({ marks: s.marks.filter((m) => m.id !== id), focusId: s.focusId === id ? null : s.focusId }));
    try {
      const { db } = await loadDb();
      await db.marks.delete(id);
      await db.photos.where('ownerId').equals(id).delete();
      const { usePhotosStore } = await import('@/features/photos/photosStore');
      usePhotosStore.setState((s) => {
        const byOwner = { ...s.byOwner };
        delete byOwner[id];
        return { byOwner };
      });
    } catch {
      fail('Impossible de supprimer ce repère.');
    }
  },

  focus: (focusId) => set({ focusId }),
}));
