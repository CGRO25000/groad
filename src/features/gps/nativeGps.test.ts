import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fix } from './gpsStore';

const plugin = vi.hoisted(() => ({
  addWatcher: vi.fn(),
  removeWatcher: vi.fn(),
  openSettings: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));

const { createNativeWatch, fixFromNative, openNativeSettings } = await import('./nativeGps');

const location = { latitude: 47.1368, longitude: 7.2476, accuracy: 6.5, altitude: 450, bearing: 87, speed: 4.2, time: 1_760_000_000_000 };

beforeEach(() => {
  plugin.addWatcher.mockReset();
  plugin.removeWatcher.mockReset();
  plugin.openSettings.mockReset();
  let next = 0;
  plugin.addWatcher.mockImplementation(async () => `w${++next}`);
  plugin.removeWatcher.mockResolvedValue(undefined);
});

describe('position native', () => {
  it('convertit une position du plugin', () => {
    expect(fixFromNative(location)).toEqual({ lng: 7.2476, lat: 47.1368, accuracy: 6.5, altitude: 450, heading: 87, speed: 4.2, timestamp: 1_760_000_000_000 });
    expect(fixFromNative({ ...location, altitude: null, bearing: null, speed: null, time: null }, 42)).toEqual({ lng: 7.2476, lat: 47.1368, accuracy: 6.5, altitude: null, heading: null, speed: null, timestamp: 42 });
  });

  it('écarte une position invalide', () => {
    expect(fixFromNative({ ...location, latitude: 91 })).toBeNull();
    expect(fixFromNative({ ...location, longitude: Number.NaN })).toBeNull();
    expect(fixFromNative({ ...location, latitude: '47' as unknown as number })).toBeNull();
  });
});

describe('observateur de position natif', () => {
  const handlers = () => ({ onFix: vi.fn<(fix: Fix) => void>(), onDenied: vi.fn(), onFailure: vi.fn() });

  it('au premier plan, ne demande ni service ni notification', async () => {
    const h = handlers();
    const watch = createNativeWatch(h);
    await watch.setBackground(false);
    expect(plugin.addWatcher).toHaveBeenCalledTimes(1);
    const options = plugin.addWatcher.mock.calls[0][0] as Record<string, unknown>;
    expect(options).toMatchObject({ requestPermissions: true, stale: false, distanceFilter: 0 });
    expect(options).not.toHaveProperty('backgroundMessage');
  });

  it('en arrière-plan, demande le service au premier plan avec sa notification', async () => {
    const watch = createNativeWatch(handlers());
    await watch.setBackground(true);
    expect(plugin.addWatcher.mock.calls[0][0]).toMatchObject({ backgroundTitle: 'Groad', backgroundMessage: expect.stringContaining('navigation') });
  });

  it('change de mode en retirant l\'ancien observateur, et ne refait rien si le mode est le même', async () => {
    const watch = createNativeWatch(handlers());
    await watch.setBackground(false);
    await watch.setBackground(false);
    expect(plugin.addWatcher).toHaveBeenCalledTimes(1);
    await watch.setBackground(true);
    expect(plugin.removeWatcher).toHaveBeenCalledWith({ id: 'w1' });
    expect(plugin.addWatcher).toHaveBeenCalledTimes(2);
    await watch.setBackground(false);
    expect(plugin.removeWatcher).toHaveBeenLastCalledWith({ id: 'w2' });
    expect(plugin.addWatcher).toHaveBeenCalledTimes(3);
  });

  it('enchaîne des changements rapides sans doublon', async () => {
    const watch = createNativeWatch(handlers());
    void watch.setBackground(false);
    void watch.setBackground(true);
    await watch.setBackground(false);
    expect(plugin.addWatcher).toHaveBeenCalledTimes(3);
    expect(plugin.removeWatcher).toHaveBeenCalledTimes(2);
  });

  it('transmet les positions et signale une autorisation refusée', async () => {
    const h = handlers();
    const watch = createNativeWatch(h);
    await watch.setBackground(false);
    const callback = plugin.addWatcher.mock.calls[0][1] as (location?: unknown, error?: unknown) => void;
    callback(location);
    expect(h.onFix).toHaveBeenCalledWith(expect.objectContaining({ lng: 7.2476, lat: 47.1368 }));
    callback({ ...location, latitude: 200 });
    callback(undefined);
    expect(h.onFix).toHaveBeenCalledTimes(1);
    callback(undefined, { code: 'OTHER' });
    expect(h.onDenied).not.toHaveBeenCalled();
    callback(undefined, { code: 'NOT_AUTHORIZED', message: 'User denied location permission' });
    expect(h.onDenied).toHaveBeenCalledTimes(1);
    expect(h.onDenied).toHaveBeenLastCalledWith('permission');
  });

  it('distingue la localisation de l\'appareil éteinte d\'une autorisation refusée', async () => {
    const h = handlers();
    await createNativeWatch(h).setBackground(false);
    const callback = plugin.addWatcher.mock.calls[0][1] as (location?: unknown, error?: unknown) => void;
    callback(undefined, { code: 'NOT_AUTHORIZED', message: 'Location services disabled.' });
    expect(h.onDenied).toHaveBeenCalledWith('services');
  });

  it('s\'arrête en retirant l\'observateur, et ignore les demandes suivantes', async () => {
    const watch = createNativeWatch(handlers());
    await watch.setBackground(true);
    await watch.stop();
    expect(plugin.removeWatcher).toHaveBeenCalledWith({ id: 'w1' });
    await watch.setBackground(false);
    expect(plugin.addWatcher).toHaveBeenCalledTimes(1);
  });

  it('retire l\'observateur arrivé après l\'arrêt', async () => {
    const watch = createNativeWatch(handlers());
    const adding = watch.setBackground(true);
    const stopping = watch.stop();
    await Promise.all([adding, stopping]);
    expect(plugin.addWatcher.mock.calls.length).toBeLessThanOrEqual(1);
    expect(plugin.removeWatcher).toHaveBeenCalledTimes(plugin.addWatcher.mock.calls.length);
  });

  it('signale un plugin qui ne démarre pas', async () => {
    plugin.addWatcher.mockRejectedValue(new Error('"BackgroundGeolocation" plugin is not implemented on android'));
    const h = handlers();
    await createNativeWatch(h).setBackground(false);
    expect(h.onFailure).toHaveBeenCalledTimes(1);
  });

  it('ouvre les réglages de l\'application', async () => {
    plugin.openSettings.mockResolvedValue(undefined);
    await openNativeSettings();
    expect(plugin.openSettings).toHaveBeenCalledTimes(1);
  });
});
