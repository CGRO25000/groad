import Dexie, { type Table } from 'dexie';
import { storageNs } from '@/features/account/namespace';
import type { OfflineArea } from '@/features/offline/types';
import type { Photo } from '@/features/photos/types';
import type { Mark } from '@/features/marks/marks';
import type { RecordingDraft, Track } from '@/features/recording/types';
import { normalizeActivity } from '@/features/routes/activities';
import { ACTIVITIES, type EditorDraft, type Route } from '@/features/routes/types';
import type { Trip } from '@/features/trips/types';

// Les enregistrements faits avec un ancien véhicule (quad, SSV) sont relus avec le type le plus proche.
function validActivity<T>(item: T): T {
  const activity = (item as { activity?: unknown } | null)?.activity;
  if (activity === undefined || (ACTIVITIES as readonly unknown[]).includes(activity)) return item;
  return { ...item, activity: normalizeActivity(activity) };
}

class GroadDb extends Dexie {
  routes!: Table<Route, string>;
  drafts!: Table<EditorDraft, string>;
  tracks!: Table<Track, string>;
  recordings!: Table<RecordingDraft, string>;
  trips!: Table<Trip, string>;
  photos!: Table<Photo, string>;
  offlineAreas!: Table<OfflineArea, string>;
  marks!: Table<Mark, string>;

  constructor() {
    super(storageNs());
    this.version(1).stores({
      routes: 'id, updatedAt, activity',
      drafts: 'key',
    });
    // v2 : traces enregistrées par GPS et enregistrement en cours (récupérable après une fermeture inattendue).
    this.version(2).stores({
      routes: 'id, updatedAt, activity',
      drafts: 'key',
      tracks: 'id, updatedAt, activity',
      recordings: 'key',
    });
    // v3 : voyages (parcours enchainés en étapes).
    this.version(3).stores({
      routes: 'id, updatedAt, activity',
      drafts: 'key',
      tracks: 'id, updatedAt, activity',
      recordings: 'key',
      trips: 'id, updatedAt',
    });
    // v4 : photos des parcours et zones de carte téléchargées pour l'usage hors ligne.
    this.version(4).stores({
      routes: 'id, updatedAt, activity',
      drafts: 'key',
      tracks: 'id, updatedAt, activity',
      recordings: 'key',
      trips: 'id, updatedAt',
      photos: 'id, ownerId, takenAt',
      offlineAreas: 'id, ownerId',
    });
    // v5 : repères posés en roulant (position, type, note ; les photos se rattachent à leur identifiant).
    this.version(5).stores({
      routes: 'id, updatedAt, activity',
      drafts: 'key',
      tracks: 'id, updatedAt, activity',
      recordings: 'key',
      trips: 'id, updatedAt',
      photos: 'id, ownerId, takenAt',
      offlineAreas: 'id, ownerId',
      marks: 'id, at',
    });

    this.routes.hook('reading', validActivity);
    this.tracks.hook('reading', validActivity);
    this.drafts.hook('reading', validActivity);
    this.recordings.hook('reading', validActivity);
  }
}

export const db = new GroadDb();

// Demande au navigateur de ne pas purger les données en cas de manque d'espace.
export function requestPersistentStorage(): void {
  void navigator.storage?.persist?.().catch(() => {});
}
