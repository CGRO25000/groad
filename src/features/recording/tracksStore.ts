import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import type { Identity } from '@/features/identity/identity';
import { cleanupAttachments } from '@/features/routes/routesStore';
import type { Track } from './types';

function failureMessage(error: unknown): string {
  const name = (error as { name?: string; inner?: { name?: string } } | null)?.name;
  const inner = (error as { inner?: { name?: string } } | null)?.inner?.name;
  return name === 'QuotaExceededError' || inner === 'QuotaExceededError'
    ? "Espace de stockage insuffisant : libérez de la place sur l'appareil ou supprimez des traces."
    : "Impossible d'accéder au stockage local de l'application.";
}

const loadDb = () => import('@/db/db');
const byRecent = (a: Track, b: Track) => b.createdAt - a.createdAt;

interface TracksState {
  tracks: Track[];
  loaded: boolean;
  load: () => Promise<void>;
  save: (track: Track) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  detach: (id: string) => Promise<boolean>;
  setIdentity: (id: string, identity: Identity) => Promise<void>;
}

export const useTracksStore = create<TracksState>()((set, get) => ({
  tracks: [],
  loaded: false,

  load: async () => {
    try {
      const { db } = await loadDb();
      const tracks = (await db.tracks.toArray()).sort(byRecent);
      set({ tracks, loaded: true });
      const { shown, hide } = useDisplayStore.getState();
      if (shown?.kind === 'track' && !tracks.some((t) => t.id === shown.id)) hide();
    } catch (error) {
      useToastStore.getState().push({ id: 'tracks-db', kind: 'error', message: failureMessage(error) });
    }
  },

  save: async (track) => {
    try {
      const { db, requestPersistentStorage } = await loadDb();
      await db.tracks.put(track);
      requestPersistentStorage();
      set((s) => ({ tracks: [track, ...s.tracks.filter((t) => t.id !== track.id)].sort(byRecent) }));
      return true;
    } catch (error) {
      useToastStore.getState().push({ id: 'tracks-db', kind: 'error', message: failureMessage(error) });
      return false;
    }
  },

  remove: async (id) => {
    if (await get().detach(id)) void cleanupAttachments(id);
  },

  // Supprime la trace seule : photos et carte téléchargée restent le temps de pouvoir annuler.
  detach: async (id) => {
    try {
      const { db } = await loadDb();
      await db.tracks.delete(id);
      set((s) => ({ tracks: s.tracks.filter((t) => t.id !== id) }));
      if (isShown(useDisplayStore.getState().shown, 'track', id)) useDisplayStore.getState().hide();
      return true;
    } catch (error) {
      useToastStore.getState().push({ id: 'tracks-db', kind: 'error', message: failureMessage(error) });
      return false;
    }
  },

  setIdentity: async (id, identity) => {
    const track = get().tracks.find((t) => t.id === id);
    if (track) await get().save({ ...track, identity });
  },
}));
