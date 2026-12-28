import { DEFAULT_ICON, useGarageStore } from '@/features/garage/garageStore';
import { IDENTITY_COLORS } from '@/features/identity/identity';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { activeProfile, updateProfile } from './accounts';

// Applique une seule fois les réponses de l'assistant d'accueil aux réglages et au garage du profil.
export function applyProfileSetup(): void {
  const profile = activeProfile(localStorage);
  const setup = profile?.setup;
  if (!profile || !setup) return;

  const settings = useSettingsStore.getState();
  settings.setDefaultActivity(setup.activity);
  settings.setRoutingConsent(setup.routingConsent);
  settings.setGeocodingConsent(setup.geocodingConsent && setup.geocodingConsentVersion === 2);
  settings.setOsmConsent(setup.osmConsent);
  settings.setWeatherConsent(setup.weatherConsent);

  if (setup.vehicleName || setup.tankL !== undefined || setup.consumption !== undefined) {
    useGarageStore.getState().add({
      name: setup.vehicleName ?? ACTIVITY_INFO[setup.activity].label,
      activity: setup.activity,
      make: '',
      model: '',
      icon: DEFAULT_ICON[setup.activity],
      color: IDENTITY_COLORS[4],
      tankL: setup.tankL,
      consumption: setup.consumption,
    });
  }
  updateProfile(localStorage, profile.id, { setup: null });
}
