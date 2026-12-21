import { useGarageStore } from '@/features/garage/garageStore';
import { locatePois } from '@/features/poi/poiPosition';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { formatDistance } from '@/lib/format';
import { cumulativeM } from '@/lib/geo';
import { capacityOf, pickVehicle, POI_OF, rangeM, resourceOf, stretches, tooLong, usableRangeM } from './autonomy';

// Message à afficher au départ quand, d'après les lieux déjà notés sur le parcours, un tronçon dépasse l'autonomie du véhicule ; null sinon.
export function autonomyWarning(route: Route): string | null {
  const { vehicles, activeId } = useGarageStore.getState();
  const vehicle = pickVehicle(vehicles, activeId, route.activity);
  const capacity = capacityOf(vehicle);
  if (!capacity) return null;
  const resource = resourceOf(route.activity);
  const avgSpeedMs = route.stats.durationS > 0 ? route.stats.distanceM / route.stats.durationS : null;
  const range = rangeM(resource, capacity, avgSpeedMs);
  if (range === null) return null;
  const usable = usableRangeM(range);
  const totalM = cumulativeM(routePath(route)).at(-1) ?? 0;
  const known = locatePois(route)
    .filter((p) => p.kind === POI_OF[resource])
    .map((p) => ({ id: p.id, name: p.name, alongM: p.alongM, offM: p.offM }));
  const worst = tooLong(stretches(known, totalM), usable).sort((a, b) => b.lengthM - a.lengthM)[0];
  if (!worst) return null;
  const what = resource === 'fuel' ? 'carburant' : 'eau';
  return `Autonomie (${what}) : ${formatDistance(worst.lengthM)} sans ravitaillement noté, pour ${formatDistance(usable)} utilisables. Voir la fiche du parcours.`;
}
