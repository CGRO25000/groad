import { useToastStore } from '@/components/toastStore';
import { ImportError } from '@/features/exchange/groadFile';
import { toRoute } from '@/features/exchange/geoImport';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { openShareLink } from '@/features/share/shareFlow';
import { payloadOfHash, ShareError } from '@/features/share/shareLink';
import { sanitizeTrip } from './sanitize';
import { parseTripFile, type TripBundle } from './tripFile';
import { useTripImportStore } from './tripImportStore';
import { decodeTrip, tripPayloadOfHash, type SharedTrip } from './tripLink';
import { useTripsStore } from './tripsStore';
import type { StageInfo, Trip } from './types';

const fail = (message: string) => useToastStore.getState().push({ kind: 'error', message });

// Voyage reçu par lien : chaque tracé devient un parcours (sans horaires, comme un tracé importé), les étapes gardent leur ordre.
export function bundleFromShared(shared: SharedTrip, makeId: () => string, now: number): TripBundle {
  const routes = shared.stages.map((stage) =>
    toRoute({ name: stage.name, coords: stage.coords, ele: stage.coords.map(() => null), kind: stage.activity }, [], stage.activity, makeId, now),
  );
  const stageInfo: Record<string, StageInfo> = {};
  routes.forEach((route, i) => {
    if (shared.stages[i].restAfter > 0) stageInfo[route.id] = { restAfter: shared.stages[i].restAfter };
  });
  const draft: Trip = { id: makeId(), name: shared.name, stageIds: routes.map((r) => r.id), maxHoursPerDay: shared.maxHoursPerDay, createdAt: now, updatedAt: now };
  if (shared.startDate) draft.startDate = shared.startDate;
  if (Object.keys(stageInfo).length > 0) draft.stageInfo = stageInfo;
  const trip = sanitizeTrip(draft);
  if (!trip) throw new ImportError('Voyage illisible.');
  return { trip, routes };
}

export function openTripFile(fileName: string, content: string): void {
  try {
    useTripImportStore.getState().open({ source: fileName, bundle: parseTripFile(content, newId) });
  } catch (error) {
    fail(error instanceof ImportError ? error.message : 'Impossible de lire ce voyage.');
  }
}

// Lien de partage (#t1=…) : le fragment est retiré de la barre d'adresse, puis le voyage passe par l'écran de confirmation.
export function openTripLink(hash: string): boolean {
  const payload = tripPayloadOfHash(hash);
  if (!payload) return false;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  try {
    useTripImportStore.getState().open({ source: 'Voyage reçu par lien', bundle: bundleFromShared(decodeTrip(payload), newId, Date.now()) });
  } catch (error) {
    fail(error instanceof ShareError || error instanceof ImportError ? error.message : 'Lien de partage illisible.');
  }
  return true;
}

// Lien collé à la main (adresse complète ou fragment) : voyage ou parcours seul. Rien n'est ouvert, seul le tracé est lu.
export function openPastedLink(text: string): boolean {
  const value = text.trim();
  let hash = value;
  if (!value.startsWith('#')) {
    try {
      hash = new URL(value).hash;
    } catch {
      return false;
    }
  }
  if (tripPayloadOfHash(hash)) return openTripLink(hash);
  if (payloadOfHash(hash)) return openShareLink(hash);
  return false;
}

// Ajoute les parcours puis le voyage ; faux si le stockage de l'appareil refuse l'un d'eux.
export async function applyTripImport({ trip, routes }: TripBundle): Promise<boolean> {
  for (const route of routes) {
    if (!(await useRoutesStore.getState().save(route))) return false;
  }
  return useTripsStore.getState().save(trip);
}
