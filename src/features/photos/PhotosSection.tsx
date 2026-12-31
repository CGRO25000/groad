import { Camera, ImagePlus, MapPin, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fitPoints } from '@/features/map/camera';
import { formatDate } from '@/lib/format';
import { MAX_PHOTOS_PER_ITEM, recentPosition, usePhotosStore } from './photosStore';
import type { Photo } from './types';

interface Owner {
  kind: 'route' | 'track' | 'mark';
  id: string;
}

const NO_PHOTOS: Photo[] = [];

// Adresse temporaire d'une image stockée, libérée quand elle n'est plus affichée.
function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export function Thumb({ photo, onOpen }: { photo: Photo; onOpen: () => void }) {
  const url = useObjectUrl(photo.thumb);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={photo.caption ? `Photo : ${photo.caption}` : `Photo du ${formatDate(photo.takenAt)}`}
      className="relative aspect-square overflow-hidden rounded-xl bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {url && <img src={url} alt="" className="size-full object-cover" />}
      {photo.lngLat && (
        <span aria-hidden="true" className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-black/60 text-white">
          <MapPin className="size-3" />
        </span>
      )}
    </button>
  );
}

export function Viewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const url = useObjectUrl(photo.blob);
  const [caption, setCaption] = useState(photo.caption ?? '');
  const save = () => {
    if ((photo.caption ?? '') !== caption.trim()) void usePhotosStore.getState().setCaption(photo, caption);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white">
      <div className="flex items-center gap-2 px-4 pt-[calc(var(--safe-top)+0.5rem)] pb-2">
        <span className="min-w-0 flex-1 truncate text-sm">{formatDate(photo.takenAt)}</span>
        {photo.lngLat && (
          <button
            type="button"
            onClick={() => {
              onClose();
              fitPoints([photo.lngLat!]);
            }}
            className="flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-white"
          >
            <MapPin className="size-4" aria-hidden="true" />
            Voir sur la carte
          </button>
        )}
        <button
          type="button"
          aria-label="Fermer"
          onClick={onClose}
          className="grid size-11 place-items-center rounded-full bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
        >
          <X className="size-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-2">
        {url && <img src={url} alt={photo.caption ?? 'Photo du parcours'} className="max-h-full max-w-full object-contain" />}
      </div>
      <div className="flex items-center gap-2 px-4 pt-2 pb-[calc(var(--safe-bottom)+0.75rem)]">
        <input
          type="text"
          value={caption}
          maxLength={200}
          onChange={(e) => setCaption(e.target.value)}
          onBlur={save}
          placeholder="Légende"
          aria-label="Légende de la photo"
          className="min-h-11 min-w-0 flex-1 rounded-2xl bg-white/15 px-4 text-base text-white outline-none placeholder:text-white/60 focus-visible:ring-2 focus-visible:ring-white"
        />
        <button
          type="button"
          aria-label="Supprimer la photo"
          onClick={() => {
            if (!window.confirm('Supprimer cette photo ?')) return;
            void usePhotosStore.getState().remove(photo);
            onClose();
          }}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
        >
          <Trash2 className="size-5" />
        </button>
      </div>
    </div>
  );
}

// Ajoute des images au parcours. Seule une photo qui vient d'être prise (appareil photo) est située par la position GPS actuelle ;
// une image de la galerie peut dater d'un autre lieu : elle est jointe sans position.
export function useAddPhotos(owner: Owner | null) {
  return async (files: FileList | null, fromCamera: boolean) => {
    if (!owner || !files) return;
    const at = fromCamera ? recentPosition() : null;
    for (const file of [...files]) await usePhotosStore.getState().add(owner, file, at);
  };
}

const BUTTON =
  'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

export function PhotosSection({ kind, id, compact = false }: Owner & { compact?: boolean }) {
  const photos = usePhotosStore((s) => s.byOwner[id] ?? NO_PHOTOS);
  const [open, setOpen] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const addPhotos = useAddPhotos({ kind, id });

  useEffect(() => {
    void usePhotosStore.getState().load(id);
  }, [id]);

  const current = photos.find((p) => p.id === open) ?? null;
  const full = photos.length >= MAX_PHOTOS_PER_ITEM;
  const onPick = (input: HTMLInputElement, fromCamera: boolean) => {
    void addPhotos(input.files, fromCamera).then(() => (input.value = ''));
  };

  return (
    <div className="space-y-3">
      {photos.length > 0 && (
        <ul className="grid grid-cols-4 gap-2">
          {photos.map((photo) => (
            <li key={photo.id}>
              <Thumb photo={photo} onOpen={() => setOpen(photo.id)} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={full} onClick={() => camera.current?.click()} className={`${BUTTON} disabled:opacity-50`}>
          <Camera className="size-4" aria-hidden="true" />
          Prendre une photo
        </button>
        <button type="button" disabled={full} onClick={() => gallery.current?.click()} className={`${BUTTON} disabled:opacity-50`}>
          <ImagePlus className="size-4" aria-hidden="true" />
          Choisir des photos
        </button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPick(e.currentTarget, true)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => onPick(e.currentTarget, false)} />
      <p className={compact ? 'hidden' : 'text-xs text-muted'}>
        Les photos restent sur cet appareil (réduites, sans métadonnées) et ne sont ni envoyées ni incluses dans les exports. Une photo prise avec l'appareil photo ici, GPS actif, apparaît sur la carte.
      </p>
      {current && <Viewer photo={current} onClose={() => setOpen(null)} />}
    </div>
  );
}
