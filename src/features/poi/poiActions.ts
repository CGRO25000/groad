import { useToastStore } from '@/components/toastStore';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { patchPoi, type Poi } from './poi';

// La date de modification du parcours reste inchangée : la liste ne doit pas se réordonner.
async function update(routeId: string, change: (pois: Poi[]) => Poi[]): Promise<boolean> {
  const route = useRoutesStore.getState().routes.find((r) => r.id === routeId);
  if (!route) return false;
  const pois = change(route.pois ?? []);
  return useRoutesStore.getState().save({ ...route, pois: pois.length > 0 ? pois : undefined });
}

export async function addPoi(routeId: string, poi: Omit<Poi, 'id'>): Promise<boolean> {
  const ok = await update(routeId, (pois) => [...pois, { ...poi, id: newId() }]);
  if (ok) useToastStore.getState().push({ kind: 'success', message: `« ${poi.name} » ajouté au parcours.` });
  return ok;
}

// Plusieurs lieux d'un coup (un seul enregistrement, un seul message).
export async function addPois(routeId: string, added: Omit<Poi, 'id'>[]): Promise<boolean> {
  if (added.length === 0) return true;
  const ok = await update(routeId, (pois) => [...pois, ...added.map((poi) => ({ ...poi, id: newId() }))]);
  if (ok) {
    useToastStore.getState().push({ kind: 'success', message: added.length === 1 ? `« ${added[0].name} » ajouté au parcours.` : `${added.length} lieux ajoutés au parcours.` });
  }
  return ok;
}

export function removePoi(routeId: string, id: string): Promise<boolean> {
  return update(routeId, (pois) => pois.filter((p) => p.id !== id));
}

export function updatePoi(routeId: string, id: string, patch: Partial<Pick<Poi, 'kind' | 'name' | 'note'>>): Promise<boolean> {
  return update(routeId, (pois) => patchPoi(pois, id, patch));
}
