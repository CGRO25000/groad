import type { ExportFile } from '@/features/exchange/exchangeActions';
import { fileSlug } from '@/features/exchange/gpx';
import type { Photo } from '@/features/photos/types';
import { zipStore } from '@/features/photos/zip';
import type { Route } from '@/features/routes/types';
import type { Trip } from './types';

// Parcours (et traces associées) dont les photos entrent dans le voyage, avec le jour de leur étape.
export interface PhotoOwner {
  id: string;
  day: number;
  name: string;
}

export interface TripPhoto {
  photo: Photo;
  day: number;
  name: string;
}

export function photoOwners(trip: Trip, routes: readonly Route[]): PhotoOwner[] {
  const byId = new Map(routes.map((r) => [r.id, r]));
  const owners: PhotoOwner[] = [];
  trip.stageIds.forEach((routeId, i) => {
    const route = byId.get(routeId);
    if (!route) return;
    owners.push({ id: routeId, day: i + 1, name: route.name });
    for (const trackId of trip.stageInfo?.[routeId]?.trackIds ?? []) owners.push({ id: trackId, day: i + 1, name: route.name });
  });
  return owners;
}

// Photos des étapes, jour après jour puis dans l'ordre de prise de vue.
export async function loadTripPhotos(owners: readonly PhotoOwner[]): Promise<TripPhoto[]> {
  if (owners.length === 0) return [];
  const { db } = await import('@/db/db');
  const photos = await db.photos.where('ownerId').anyOf(owners.map((o) => o.id)).toArray();
  const byOwner = new Map<string, PhotoOwner>();
  for (const owner of owners) if (!byOwner.has(owner.id)) byOwner.set(owner.id, owner);
  return photos
    .flatMap((photo) => {
      const owner = byOwner.get(photo.ownerId);
      return owner ? [{ photo, day: owner.day, name: owner.name }] : [];
    })
    .sort((a, b) => a.day - b.day || a.photo.takenAt - b.photo.takenAt);
}

// Un fichier JPEG par photo, nommé d'après le jour et l'étape : « jour-2-col-du-jura-03.jpg ».
export function photoFiles(photos: readonly TripPhoto[]): ExportFile<Blob>[] {
  const counts = new Map<number, number>();
  return photos.map(({ photo, day, name }) => {
    const n = (counts.get(day) ?? 0) + 1;
    counts.set(day, n);
    return { name: `jour-${day}-${fileSlug(name)}-${String(n).padStart(2, '0')}.jpg`, mime: 'image/jpeg', content: photo.blob };
  });
}

export async function photosZip(photos: readonly TripPhoto[], tripName: string): Promise<ExportFile<Blob>> {
  const entries = await Promise.all(photoFiles(photos).map(async (f) => ({ name: f.name, data: new Uint8Array(await f.content.arrayBuffer()) })));
  return { name: `${fileSlug(tripName)}-photos.zip`, mime: 'application/zip', content: zipStore(entries) };
}
