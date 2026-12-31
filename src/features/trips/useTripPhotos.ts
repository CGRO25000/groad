import { useEffect, useMemo, useState } from 'react';
import { usePhotosStore } from '@/features/photos/photosStore';
import type { Route } from '@/features/routes/types';
import { loadTripPhotos, photoOwners, type TripPhoto } from './tripPhotos';
import type { Trip } from './types';

// Photos des parcours (et des traces associées) des étapes du voyage ; elles suivent les ajouts, légendes et suppressions.
export function useTripPhotos(trip: Trip, routes: readonly Route[]): TripPhoto[] {
  const owners = useMemo(() => photoOwners(trip, routes), [trip, routes]);
  const changes = usePhotosStore((s) => s.byOwner);
  const [photos, setPhotos] = useState<TripPhoto[]>([]);

  useEffect(() => {
    let alive = true;
    loadTripPhotos(owners).then(
      (list) => alive && setPhotos(list),
      () => alive && setPhotos([]),
    );
    return () => {
      alive = false;
    };
  }, [owners, changes]);

  return photos;
}
