import { countryOf } from '@/features/country/countries';
import { DEFAULT_ICON, useGarageStore } from '@/features/garage/garageStore';
import { IDENTITY_COLORS } from '@/features/identity/identity';
import { useViewStore } from '@/features/map/viewStore';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { activeProfile, updateProfile } from './accounts';

// Applique une seule fois les réponses de l'assistant d'accueil aux réglages, au garage et à la carte du profil.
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

  const country = countryOf(setup.country);
  if (country) {
    settings.setCountry(country.code);
    // Un profil neuf n'a encore aucune vue enregistrée : la carte s'ouvre sur son pays.
    useViewStore.getState().setView({ center: country.center, zoom: country.zoom, bearing: 0 });
  }

  const label = [setup.make, setup.model].filter(Boolean).join(' ');
  if (label || setup.vehicleName || setup.tankL !== undefined || setup.consumption !== undefined) {
    useGarageStore.getState().add({
      name: setup.vehicleName ?? (label || ACTIVITY_INFO[setup.activity].label),
      activity: setup.activity,
      make: setup.make ?? '',
      model: setup.model ?? '',
      icon: DEFAULT_ICON[setup.activity],
      color: IDENTITY_COLORS[4],
      tankL: setup.tankL,
      consumption: setup.consumption,
    });
  }
  updateProfile(localStorage, profile.id, { setup: null });
}
