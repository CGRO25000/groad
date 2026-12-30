import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileSetup } from './accounts';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

const BASE: ProfileSetup = { activity: '4x4', routingConsent: true, geocodingConsent: false, osmConsent: false, weatherConsent: true };

// Les stores sont réimportés à chaque test : ils lisent localStorage à leur création.
async function applyFor(setup: ProfileSetup) {
  const accounts = await import('./accounts');
  const profile = accounts.createProfile(localStorage, { name: 'Camille', provider: 'local', setup });
  accounts.startSession(localStorage, profile.id);
  const { applyProfileSetup } = await import('./setup');
  applyProfileSetup();
  return {
    settings: (await import('@/features/settings/settingsStore')).useSettingsStore.getState(),
    garage: (await import('@/features/garage/garageStore')).useGarageStore.getState(),
    view: (await import('@/features/map/viewStore')).useViewStore.getState(),
    profile: accounts.activeProfile(localStorage),
  };
}

describe('applyProfileSetup', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('applique le pays (réglage et vue de départ) et crée le véhicule avec sa marque et son modèle', async () => {
    const { settings, garage, view, profile } = await applyFor({ ...BASE, country: 'FR', activity: 'moto', make: 'KTM', model: '690 Enduro R' });
    expect(settings.country).toBe('FR');
    expect(settings.defaultActivity).toBe('moto');
    expect(view.center).toEqual([2.4, 46.6]);
    expect(view.zoom).toBeCloseTo(5.2);
    expect(garage.vehicles).toHaveLength(1);
    expect(garage.vehicles[0]).toMatchObject({ name: 'KTM 690 Enduro R', make: 'KTM', model: '690 Enduro R', activity: 'moto' });
    // Les réponses ne sont appliquées qu'une fois.
    expect(profile?.setup).toBeUndefined();
  });

  it('garde le nom choisi pour le véhicule', async () => {
    const { garage } = await applyFor({ ...BASE, make: 'Suzuki', model: 'Jimny', vehicleName: 'Mon Jimny' });
    expect(garage.vehicles[0]).toMatchObject({ name: 'Mon Jimny', make: 'Suzuki', model: 'Jimny' });
  });

  it('ne touche ni au pays ni à la carte quand aucun pays n\'est choisi, et ne crée pas de véhicule vide', async () => {
    const { settings, garage, view } = await applyFor(BASE);
    expect(settings.country).toBeNull();
    expect(view.center).toEqual([8.2, 46.8]);
    expect(view.zoom).toBe(7);
    expect(garage.vehicles).toHaveLength(0);
  });
});
