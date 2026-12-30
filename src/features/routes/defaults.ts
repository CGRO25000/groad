import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { Avoid } from '@/features/routing/avoid';
import type { Activity } from './types';

// Type de véhicule proposé pour un nouveau parcours : celui du véhicule actif du garage, sinon le réglage.
export function defaultActivity(): Activity {
  return activeVehicle(useGarageStore.getState())?.activity ?? useSettingsStore.getState().defaultActivity;
}

// Péages et autoroutes évités par défaut pour un nouveau parcours : le réglage de l'utilisateur.
export function defaultAvoid(): Avoid {
  const { avoidTolls, avoidMotorways } = useSettingsStore.getState();
  return { ...(avoidTolls ? { tolls: true } : {}), ...(avoidMotorways ? { motorways: true } : {}) };
}
