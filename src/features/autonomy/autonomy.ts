import type { Vehicle } from '@/features/garage/garageStore';
import type { PoiKind } from '@/features/poi/poi';
import type { Activity } from '@/features/routes/types';

// Carburant pour les véhicules à moteur, eau à pied et à vélo.
export type Resource = 'fuel' | 'water';

export const resourceOf = (activity: Activity): Resource => (activity === 'vtt' || activity === 'rando' ? 'water' : 'fuel');

export const POI_OF: Record<Resource, PoiKind> = { fuel: 'fuel', water: 'water' };

// Part de la réserve gardée en sécurité : on ne compte jamais sur le dernier litre (consommation réelle variable, station fermée…).
export const RESERVE_RATIO = 0.15;

export interface Capacity {
  // Litres emportés au départ (réservoir plein, ou eau emportée).
  tankL: number;
  // L/100 km à moteur, L/h à pied ou à vélo.
  consumption: number;
}

export function capacityOf(vehicle: Pick<Vehicle, 'tankL' | 'consumption'> | null | undefined): Capacity | null {
  const tankL = vehicle?.tankL;
  const consumption = vehicle?.consumption;
  if (tankL === undefined || consumption === undefined || !(tankL > 0) || !(consumption > 0)) return null;
  return { tankL, consumption };
}

// Véhicule dont on utilise la capacité pour un parcours : le véhicule actif s'il convient, sinon un véhicule du même type renseigné.
export function pickVehicle(vehicles: Vehicle[], activeId: string | null, activity: Activity): Vehicle | null {
  const resource = resourceOf(activity);
  const fits = (v: Vehicle) => resourceOf(v.activity) === resource && capacityOf(v) !== null;
  const active = vehicles.find((v) => v.id === activeId);
  if (active && fits(active)) return active;
  return vehicles.find((v) => v.activity === activity && fits(v)) ?? vehicles.find(fits) ?? null;
}

// Distance couverte avec le plein (m). À pied ou à vélo, l'eau se compte en heures : elle est convertie avec l'allure moyenne du parcours.
export function rangeM(resource: Resource, capacity: Capacity, avgSpeedMs: number | null): number | null {
  if (resource === 'fuel') return (capacity.tankL / capacity.consumption) * 100_000;
  if (avgSpeedMs === null || !(avgSpeedMs > 0)) return null;
  return (capacity.tankL / capacity.consumption) * 3600 * avgSpeedMs;
}

export const usableRangeM = (rangeMeters: number): number => rangeMeters * (1 - RESERVE_RATIO);

export interface Stop {
  id: string;
  name: string;
  // Distance depuis le départ, le long du tracé, et écart entre le lieu et le tracé.
  alongM: number;
  offM: number;
}

export interface Stretch {
  from: Stop | null;
  to: Stop | null;
  fromM: number;
  toM: number;
  // Distance réellement à couvrir : le trajet le long du tracé plus les détours pour atteindre et quitter les lieux.
  lengthM: number;
}

const START: Stop = { id: 'start', name: 'Départ', alongM: 0, offM: 0 };

// Tronçons entre deux ravitaillements consécutifs, départ et arrivée compris (départ supposé avec le plein).
export function stretches(stops: Stop[], totalM: number): Stretch[] {
  const sorted = [...stops].filter((s) => s.alongM > 0 && s.alongM < totalM).sort((a, b) => a.alongM - b.alongM);
  const end: Stop = { id: 'end', name: 'Arrivée', alongM: totalM, offM: 0 };
  const chain = [START, ...sorted, end];
  const out: Stretch[] = [];
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1];
    const b = chain[i];
    out.push({
      from: i === 1 ? null : a,
      to: i === chain.length - 1 ? null : b,
      fromM: a.alongM,
      toM: b.alongM,
      lengthM: b.alongM - a.alongM + a.offM + b.offM,
    });
  }
  return out;
}

export const tooLong = (all: Stretch[], usableM: number): Stretch[] => all.filter((s) => s.lengthM > usableM);

export interface Plan {
  // Lieux à ajouter (parmi les candidats) pour que chaque tronçon reste dans l'autonomie.
  chosen: Stop[];
  // Premier tronçon impossible à franchir même avec tous les lieux candidats ; null si le parcours est réalisable.
  stuck: Stretch | null;
}

// Plan de ravitaillement : à chaque étape, le lieu le plus lointain encore atteignable avec l'autonomie utilisable.
export function planStops(known: Stop[], candidates: Stop[], totalM: number, usableM: number): Plan {
  const all = [...known, ...candidates].filter((s) => s.alongM > 0 && s.alongM < totalM);
  const isKnown = new Set(known.map((s) => s.id));
  const chosen: Stop[] = [];
  let cur: Stop = START;
  for (let guard = 0; guard < 200; guard++) {
    if (totalM - cur.alongM + cur.offM <= usableM) return { chosen, stuck: null };
    let best: Stop | null = null;
    for (const s of all) {
      if (s.alongM <= cur.alongM) continue;
      if (s.alongM - cur.alongM + cur.offM + s.offM > usableM) continue;
      if (best === null || s.alongM > best.alongM || (s.alongM === best.alongM && s.offM < best.offM)) best = s;
    }
    if (best === null) {
      const next = all.filter((s) => s.alongM > cur.alongM).sort((a, b) => a.alongM - b.alongM)[0];
      return {
        chosen,
        stuck: {
          from: cur === START ? null : cur,
          to: next ?? null,
          fromM: cur.alongM,
          toM: next ? next.alongM : totalM,
          lengthM: (next ? next.alongM : totalM) - cur.alongM + cur.offM + (next?.offM ?? 0),
        },
      };
    }
    if (!isKnown.has(best.id)) chosen.push(best);
    cur = best;
  }
  return { chosen, stuck: null };
}
