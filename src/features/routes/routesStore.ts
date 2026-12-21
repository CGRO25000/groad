import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import { identityOf, pickIdentity, type Identity } from '@/features/identity/identity';
import type { Route } from './types';

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function failureMessage(error: unknown): string {
  const name = (error as { name?: string; inner?: { name?: string } } | null)?.name;
  const inner = (error as { inner?: { name?: string } } | null)?.inner?.name;
  return name === 'QuotaExceededError' || inner === 'QuotaExceededError'
    ? "Espace de stockage insuffisant : libérez de la place sur l'appareil ou supprimez des parcours."
    : "Impossible d'accéder au stockage local de l'application.";
}

// Changé à la demande : IndexedDB n'est pas nécessaire au premier affichage.
const loadDb = () => import('@/db/db');

// Photos et carte téléchargée d'un parcours ou d'une trace supprimé : elles n'ont plus de raison d'occuper l'espace de l'appareil.
export async function cleanupAttachments(ownerId: string): Promise<void> {
  const [{ usePhotosStore }, { useOfflineStore }] = await Promise.all([
    import('@/features/photos/photosStore'),
    import('@/features/offline/offlineStore'),
  ]);
  await Promise.all([usePhotosStore.getState().removeAllOf(ownerId), useOfflineStore.getState().remove(ownerId)]);
}

interface RoutesState {
  routes: Route[];
  loaded: boolean;
  load: () => Promise<void>;
  save: (route: Route) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  detach: (id: string) => Promise<boolean>;
  duplicate: (id: string) => Promise<void>;
  setIdentity: (id: string, identity: Identity) => Promise<void>;
}

const byRecent = (a: Route, b: Route) => b.updatedAt - a.updatedAt;

export const useRoutesStore = create<RoutesState>()((set, get) => ({
  routes: [],
  loaded: false,

  load: async () => {
    try {
      const { db } = await loadDb();
      const routes = (await db.routes.toArray()).sort(byRecent);
      set({ routes, loaded: true });
      // Un parcours affiché qui n'existe plus (supprimé ailleurs) ne doit pas rester sélectionné.
      const { shown, hide } = useDisplayStore.getState();
      if (shown?.kind === 'route' && !routes.some((r) => r.id === shown.id)) hide();
    } catch (error) {
      useToastStore.getState().push({ id: 'routes-db', kind: 'error', message: failureMessage(error) });
    }
  },

  save: async (route) => {
    try {
      const { db, requestPersistentStorage } = await loadDb();
      await db.routes.put(route);
      requestPersistentStorage();
      set((s) => ({ routes: [route, ...s.routes.filter((r) => r.id !== route.id)].sort(byRecent) }));
      return true;
    } catch (error) {
      useToastStore.getState().push({ id: 'routes-db', kind: 'error', message: failureMessage(error) });
      return false;
    }
  },

  remove: async (id) => {
    if (await get().detach(id)) void cleanupAttachments(id);
  },

  // Supprime le parcours seul : photos et carte téléchargée restent le temps de pouvoir annuler.
  detach: async (id) => {
    try {
      const { db } = await loadDb();
      await db.routes.delete(id);
      set((s) => ({ routes: s.routes.filter((r) => r.id !== id) }));
      if (isShown(useDisplayStore.getState().shown, 'route', id)) useDisplayStore.getState().hide();
      return true;
    } catch (error) {
      useToastStore.getState().push({ id: 'routes-db', kind: 'error', message: failureMessage(error) });
      return false;
    }
  },

  duplicate: async (id) => {
    const source = get().routes.find((r) => r.id === id);
    if (!source) return;
    const now = Date.now();
    const identity = pickIdentity(get().routes.map(identityOf));
    const copy: Route = { ...source, id: newId(), name: `${source.name} (copie)`, identity, createdAt: now, updatedAt: now };
    if (await get().save(copy)) useDisplayStore.getState().show('route', copy.id);
  },

  // La date de modification reste inchangée : la liste ne doit pas se réordonner.
  setIdentity: async (id, identity) => {
    const route = get().routes.find((r) => r.id === id);
    if (route) await get().save({ ...route, identity });
  },
}));
