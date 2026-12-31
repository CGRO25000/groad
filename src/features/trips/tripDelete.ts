import { deleteWithUndo } from '@/components/undoDelete';
import { useTripRunStore } from './tripRunStore';
import { useTripsStore } from './tripsStore';
import type { Trip } from './types';

// Suppression d'un voyage, annulable quelques secondes ; la navigation du voyage s'arrête.
export function deleteTrip(trip: Trip): Promise<void> {
  if (useTripRunStore.getState().tripId === trip.id) useTripRunStore.getState().end();
  return deleteWithUndo({
    label: trip.name,
    remove: async () => {
      await useTripsStore.getState().remove(trip.id);
      return !useTripsStore.getState().trips.some((t) => t.id === trip.id);
    },
    restore: () => useTripsStore.getState().save(trip),
  });
}
