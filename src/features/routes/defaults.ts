import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { Activity } from './types';

// Type de véhicule proposé pour un nouveau parcours : celui du véhicule actif du garage, sinon le réglage.
export function defaultActivity(): Activity {
  return activeVehicle(useGarageStore.getState())?.activity ?? useSettingsStore.getState().defaultActivity;
}
