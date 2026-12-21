import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { Activity } from '@/features/routes/types';
import { normalizeActivity } from '@/features/routes/activities';
import type { MaintenanceItem } from '@/features/stats/maintenance';

export const VEHICLE_ICONS = ['arrow', 'car', 'suv', 'moto', 'bike'] as const;
export type VehicleIcon = (typeof VEHICLE_ICONS)[number];

export const VEHICLE_ICON_LABEL: Record<VehicleIcon, string> = {
  arrow: 'Flèche',
  car: 'Voiture',
  suv: '4x4',
  moto: 'Moto',
  bike: 'Vélo',
};

// Icône proposée d'office pour chaque type de véhicule.
export const DEFAULT_ICON: Record<Activity, VehicleIcon> = {
  '4x4': 'suv',
  moto: 'moto',
  vtt: 'bike',
  rando: 'arrow',
};

export interface Vehicle {
  id: string;
  name: string;
  activity: Activity;
  make: string;
  model: string;
  // Aspect du véhicule sur la carte.
  icon: VehicleIcon;
  color: string;
  // Capacité du réservoir (L) pour un véhicule à moteur, de la réserve d'eau (L) à pied ou à vélo.
  tankL?: number;
  // Consommation : L/100 km à moteur, L d'eau par heure à pied ou à vélo.
  consumption?: number;
  // Entretiens à prévoir (vidange, chaîne, pneus…), suivis d'après les traces enregistrées.
  maintenance?: MaintenanceItem[];
}

export type VehicleDraft = Omit<Vehicle, 'id'>;

interface GarageState {
  vehicles: Vehicle[];
  // Véhicule représenté sur la carte ; son type devient celui des nouveaux parcours.
  activeId: string | null;
  add: (draft: VehicleDraft) => string;
  update: (id: string, draft: VehicleDraft) => void;
  remove: (id: string) => void;
  setActive: (id: string | null) => void;
  setMaintenance: (id: string, maintenance: MaintenanceItem[]) => void;
}

const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const useGarageStore = create<GarageState>()(
  persist(
    (set) => ({
      vehicles: [],
      activeId: null,
      add: (draft) => {
        const id = newId();
        set((s) => ({ vehicles: [...s.vehicles, { ...draft, id }], activeId: s.activeId ?? id }));
        return id;
      },
      update: (id, draft) => set((s) => ({ vehicles: s.vehicles.map((v) => (v.id === id ? { ...draft, id, maintenance: draft.maintenance ?? v.maintenance } : v)) })),
      remove: (id) =>
        set((s) => ({ vehicles: s.vehicles.filter((v) => v.id !== id), activeId: s.activeId === id ? null : s.activeId })),
      setActive: (activeId) => set({ activeId }),
      setMaintenance: (id, maintenance) => set((s) => ({ vehicles: s.vehicles.map((v) => (v.id === id ? { ...v, maintenance: maintenance.length > 0 ? maintenance : undefined } : v)) })),
    }),
    {
      name: storageKey('garage'),
      version: 2,
      // v2 : quad et SSV supprimés ; les véhicules existants passent au type et à l'icône les plus proches.
      migrate: (stored) => {
        const state = stored as { vehicles?: Vehicle[]; activeId?: string | null };
        const vehicles = (state.vehicles ?? []).map((v) => {
          const activity = normalizeActivity(v.activity);
          const known = (VEHICLE_ICONS as readonly string[]).includes(v.icon);
          return { ...v, activity, icon: known ? v.icon : DEFAULT_ICON[activity] };
        });
        return { vehicles, activeId: state.activeId ?? null } as GarageState;
      },
    },
  ),
);

export function activeVehicle(state: Pick<GarageState, 'vehicles' | 'activeId'>): Vehicle | null {
  return state.vehicles.find((v) => v.id === state.activeId) ?? null;
}

// Marques courantes par type de véhicule : suggestions de saisie, le modèle reste libre.
export const MAKES: Record<Activity, string[]> = {
  '4x4': [
    'Dacia',
    'Ford',
    'Ineos',
    'Isuzu',
    'Jeep',
    'Lada',
    'Land Rover',
    'Mahindra',
    'Mercedes-Benz',
    'Mitsubishi',
    'Nissan',
    'Suzuki',
    'Toyota',
    'Volkswagen',
  ],
  moto: [
    'Beta',
    'BMW',
    'Ducati',
    'Fantic',
    'GasGas',
    'Honda',
    'Husqvarna',
    'Kawasaki',
    'KTM',
    'Royal Enfield',
    'Sherco',
    'Suzuki',
    'Triumph',
    'Yamaha',
  ],
  vtt: ['BH', 'Canyon', 'Cannondale', 'Commencal', 'Cube', 'Giant', 'Lapierre', 'Orbea', 'Santa Cruz', 'Scott', 'Specialized', 'Trek'],
  rando: [],
};
