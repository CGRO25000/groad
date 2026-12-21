import { useToastStore } from '@/components/toastStore';
import { startNavigation } from '@/features/navigation/navController';
import { useNavStore } from '@/features/navigation/navStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { useRoutesStore } from '@/features/routes/routesStore';
import { withProgress, withStage } from './tripEdit';
import { useTripRunStore } from './tripRunStore';
import { useTripsStore } from './tripsStore';
import { infoOf, type Trip } from './types';

const toast = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

const existingRoutes = (): Set<string> => new Set(useRoutesStore.getState().routes.map((r) => r.id));

// Première étape pas encore faite dont le parcours existe ; null quand tout est fait.
export function currentStageIndex(trip: Trip, existing: ReadonlySet<string> = existingRoutes()): number | null {
  const index = trip.stageIds.findIndex((id) => existing.has(id) && infoOf(trip, id).done !== true);
  return index < 0 ? null : index;
}

export async function setStageDone(tripId: string, routeId: string, done: boolean): Promise<void> {
  const now = Date.now();
  const existing = existingRoutes();
  await useTripsStore.getState().update(tripId, (trip) => withProgress(withStage(trip, routeId, { done: done || undefined, doneAt: done ? now : undefined }), existing, now));
}

export async function linkTrack(tripId: string, routeId: string, trackId: string, linked: boolean): Promise<void> {
  await useTripsStore.getState().update(tripId, (trip) => {
    const ids = infoOf(trip, routeId).trackIds ?? [];
    return withStage(trip, routeId, { trackIds: linked ? [...new Set([...ids, trackId])] : ids.filter((id) => id !== trackId) });
  });
}

// Lance la navigation d'une étape (la première restante par défaut) et fait du voyage le voyage en cours.
export async function launchTrip(tripId: string, index?: number): Promise<boolean> {
  const trips = useTripsStore.getState();
  if (!trips.loaded) await trips.load();
  if (!useRoutesStore.getState().loaded) await useRoutesStore.getState().load();
  const trip = useTripsStore.getState().trips.find((t) => t.id === tripId);
  if (!trip) return false;
  const existing = existingRoutes();
  const at = index ?? currentStageIndex(trip, existing);
  if (at === null || !trip.stageIds[at]) {
    toast('info', trip.stageIds.length === 0 ? 'Ajoutez au moins une étape avant de lancer le voyage.' : 'Toutes les étapes sont faites : décochez-en une pour la refaire.');
    return false;
  }
  const route = useRoutesStore.getState().routes.find((r) => r.id === trip.stageIds[at]);
  if (!route) {
    toast('error', 'Le parcours de cette étape a été supprimé : retirez l’étape du voyage.');
    return false;
  }
  if (!startNavigation({ kind: 'route', route })) return false;
  useTripRunStore.getState().begin(tripId);
  const now = Date.now();
  if (trip.startedAt === undefined || trip.finishedAt !== undefined) {
    await useTripsStore.getState().update(tripId, (t) => ({ ...t, startedAt: t.startedAt ?? now, finishedAt: undefined }));
  }
  return true;
}

// Au démarrage de l'application : une étape arrivée est cochée, un voyage terminé est quitté, une trace enregistrée est proposée à l'étape en cours.
export function bootTripRun(): () => void {
  void useTripsStore.getState().load();

  const stopNav = useNavStore.subscribe((state, previous) => {
    if (state.status !== 'arrived' || previous.status === 'arrived' || state.source?.kind !== 'route') return;
    const { tripId } = useTripRunStore.getState();
    const trip = tripId ? useTripsStore.getState().trips.find((t) => t.id === tripId) : undefined;
    const routeId = state.source.id;
    if (!trip || !trip.stageIds.includes(routeId) || infoOf(trip, routeId).done) return;
    void setStageDone(trip.id, routeId, true).then(() => toast('success', `Étape ${trip.stageIds.indexOf(routeId) + 1} terminée : « ${state.name} ».`));
  });

  const stopTrips = useTripsStore.subscribe((state, previous) => {
    const { tripId } = useTripRunStore.getState();
    if (!tripId) return;
    const now = state.trips.find((t) => t.id === tripId);
    const before = previous.trips.find((t) => t.id === tripId);
    if (!now) {
      if (state.loaded) useTripRunStore.getState().end();
      return;
    }
    if (before && now.finishedAt !== undefined && before.finishedAt === undefined) {
      useTripRunStore.getState().end();
      toast('success', `Voyage « ${now.name} » terminé : toutes les étapes sont faites.`);
    }
  });

  const stopTracks = useTracksStore.subscribe((state, previous) => {
    if (state.tracks.length <= previous.tracks.length) return;
    const { tripId } = useTripRunStore.getState();
    const trip = tripId ? useTripsStore.getState().trips.find((t) => t.id === tripId) : undefined;
    if (!trip || trip.stageIds.length === 0) return;
    const known = new Set(previous.tracks.map((t) => t.id));
    const fresh = state.tracks.find((t) => !known.has(t.id) && Date.now() - t.createdAt < 60_000);
    if (!fresh) return;
    const index = currentStageIndex(trip) ?? trip.stageIds.length - 1;
    const routeId = trip.stageIds[index];
    useToastStore.getState().push({
      id: 'trip-track',
      kind: 'info',
      message: `Trace « ${fresh.name} » enregistrée.`,
      durationMs: 12_000,
      action: { label: `Ajouter à l’étape ${index + 1}`, run: () => void linkTrack(trip.id, routeId, fresh.id, true) },
    });
  });

  return () => {
    stopNav();
    stopTrips();
    stopTracks();
  };
}
