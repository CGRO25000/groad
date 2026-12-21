import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import type { LngLat } from '@/lib/geo';
import { resizeImage } from './resize';
import type { Photo } from './types';

const loadDb = () => import('@/db/db');

export const MAX_PHOTOS_PER_ITEM = 60;
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Position GPS de moins de deux minutes, pour situer une photo prise maintenant ; null sinon.
export function recentPosition(): LngLat | null {
  const fix = useGpsStore.getState().fix;
  return fix && Date.now() - fix.timestamp < 120_000 ? [fix.lng, fix.lat] : null;
}

interface PhotosState {
  byOwner: Record<string, Photo[]>;
  load: (ownerId: string) => Promise<void>;
  add: (owner: { kind: 'route' | 'track' | 'mark'; id: string }, file: File, at: LngLat | null) => Promise<boolean>;
  remove: (photo: Photo) => Promise<void>;
  setCaption: (photo: Photo, caption: string) => Promise<void>;
  removeAllOf: (ownerId: string) => Promise<void>;
}

const errorToast = (message: string) => useToastStore.getState().push({ kind: 'error', message });

export const usePhotosStore = create<PhotosState>()((set, get) => ({
  byOwner: {},

  load: async (ownerId) => {
    try {
      const { db } = await loadDb();
      const photos = await db.photos.where('ownerId').equals(ownerId).sortBy('takenAt');
      set((s) => ({ byOwner: { ...s.byOwner, [ownerId]: photos } }));
    } catch {
      errorToast("Impossible de lire les photos enregistrées sur l'appareil.");
    }
  },

  add: async (owner, file, at) => {
    if (!file.type.startsWith('image/')) {
      errorToast(`« ${file.name || 'Ce fichier'} » n'est pas une image.`);
      return false;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      errorToast('Image trop volumineuse (40 Mo maximum).');
      return false;
    }
    if ((get().byOwner[owner.id]?.length ?? 0) >= MAX_PHOTOS_PER_ITEM) {
      errorToast(`${MAX_PHOTOS_PER_ITEM} photos maximum par parcours.`);
      return false;
    }
    try {
      const [blob, thumb] = await Promise.all([resizeImage(file, 1280, 0.82), resizeImage(file, 240, 0.7)]);
      const photo: Photo = { id: newId(), ownerKind: owner.kind, ownerId: owner.id, blob, thumb, lngLat: at, takenAt: Date.now() };
      const { db, requestPersistentStorage } = await loadDb();
      await db.photos.put(photo);
      requestPersistentStorage();
      set((s) => ({ byOwner: { ...s.byOwner, [owner.id]: [...(s.byOwner[owner.id] ?? []), photo] } }));
      return true;
    } catch (error) {
      const name = (error as { name?: string; inner?: { name?: string } } | null)?.name;
      errorToast(
        name === 'QuotaExceededError'
          ? "Espace de stockage insuffisant : supprimez des photos ou des cartes téléchargées."
          : "Impossible d'ajouter cette photo (format non pris en charge ?).",
      );
      return false;
    }
  },

  remove: async (photo) => {
    try {
      const { db } = await loadDb();
      await db.photos.delete(photo.id);
      set((s) => ({ byOwner: { ...s.byOwner, [photo.ownerId]: (s.byOwner[photo.ownerId] ?? []).filter((p) => p.id !== photo.id) } }));
    } catch {
      errorToast('Impossible de supprimer la photo.');
    }
  },

  setCaption: async (photo, caption) => {
    const updated: Photo = { ...photo, caption: caption.trim().slice(0, 200) || undefined };
    try {
      const { db } = await loadDb();
      await db.photos.put(updated);
      set((s) => ({
        byOwner: { ...s.byOwner, [photo.ownerId]: (s.byOwner[photo.ownerId] ?? []).map((p) => (p.id === photo.id ? updated : p)) },
      }));
    } catch {
      errorToast('Impossible d’enregistrer la légende.');
    }
  },

  removeAllOf: async (ownerId) => {
    try {
      const { db } = await loadDb();
      await db.photos.where('ownerId').equals(ownerId).delete();
      set((s) => {
        const byOwner = { ...s.byOwner };
        delete byOwner[ownerId];
        return { byOwner };
      });
    } catch {
      // Le parcours est déjà supprimé : des photos orphelines ne gênent pas.
    }
  },
}));
