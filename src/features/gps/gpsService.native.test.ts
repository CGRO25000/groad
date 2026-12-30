import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativeHandlers } from './nativeGps';

const native = vi.hoisted(() => ({
  handlers: null as NativeHandlers | null,
  setBackground: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
}));

vi.mock('./nativeGps', () => ({
  createNativeWatch: (handlers: NativeHandlers) => {
    native.handlers = handlers;
    return { setBackground: native.setBackground, stop: native.stop };
  },
}));
vi.mock('@/lib/platform', () => ({ isNative: () => true, platformName: () => 'android' }));
vi.mock('./wakeLock', () => ({ acquireWakeLock: vi.fn(), releaseWakeLock: vi.fn() }));

const geolocation = {
  watchPosition: vi.fn(() => 7),
  clearWatch: vi.fn(),
  getCurrentPosition: vi.fn(),
};

const nativeFix = { lng: 7.2476, lat: 47.1368, accuracy: 8, altitude: null, heading: null, speed: null, timestamp: 1_000 };

// Les modules gardent un état global (GPS démarré, minuteries) : on les recharge à chaque test.
async function load() {
  vi.resetModules();
  const service = await import('./gpsService');
  const { useGpsStore } = await import('./gpsStore');
  const { useToastStore } = await import('@/components/toastStore');
  return { ...service, useGpsStore, useToastStore };
}

describe('GPS de l\'application Android', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.handlers = null;
    native.setBackground.mockClear();
    native.stop.mockClear();
    geolocation.watchPosition.mockClear();
    geolocation.clearWatch.mockClear();
    vi.stubGlobal('navigator', { geolocation });
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: 'visible' });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('n\'utilise que le service natif tant qu\'il donne des positions', async () => {
    const { startGps, stopGps, useGpsStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(0);
    expect(native.setBackground).toHaveBeenCalledWith(false);
    native.handlers!.onFix(nativeFix);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expect(useGpsStore.getState().status).toBe('active');
    stopGps();
  });

  it('sans position native après 8 s, laisse le navigateur prendre le relais, puis le coupe quand le natif répond', async () => {
    const { startGps, stopGps } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    native.handlers!.onFix(nativeFix);
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
    stopGps();
  });

  it('bascule sur le navigateur quand le plugin natif ne démarre pas', async () => {
    const { startGps, stopGps, useGpsStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(0);
    native.handlers!.onFailure();
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    expect(useGpsStore.getState().status).toBe('searching');
    stopGps();
  });

  it('signale l\'échec quand le navigateur ne sait pas non plus localiser', async () => {
    vi.stubGlobal('navigator', {});
    const { startGps, useGpsStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(0);
    native.handlers!.onFailure();
    expect(useGpsStore.getState().status).toBe('unavailable');
  });

  it('distingue une autorisation refusée de la localisation éteinte', async () => {
    const { startGps, useGpsStore, useToastStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(0);
    native.handlers!.onDenied('permission');
    expect(useGpsStore.getState()).toMatchObject({ status: 'denied', issue: 'permission' });
    expect(useToastStore.getState().toasts[0]?.message).toContain('réglages de l\'application');

    startGps();
    await vi.advanceTimersByTimeAsync(0);
    native.handlers!.onDenied('services');
    expect(useGpsStore.getState()).toMatchObject({ status: 'denied', issue: 'services' });
    expect(useToastStore.getState().toasts[0]?.message).toContain('localisation du téléphone est désactivée');
  });

  it('explique quoi vérifier après 20 s sans position, une seule fois', async () => {
    const { startGps, stopGps, useToastStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(useToastStore.getState().toasts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(useToastStore.getState().toasts).toEqual([expect.objectContaining({ id: 'gps-slow', action: expect.objectContaining({ label: 'Comment faire' }) })]);
    stopGps();
  });

  it('ne dit rien quand la position est arrivée entre-temps', async () => {
    const { startGps, stopGps, useToastStore } = await load();
    startGps();
    await vi.advanceTimersByTimeAsync(0);
    native.handlers!.onFix(nativeFix);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(useToastStore.getState().toasts).toHaveLength(0);
    stopGps();
  });
});
