import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entitlements } from '@/features/cloud/profileApi';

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

const PRO: Entitlements = { plan: 'pro', name: 'Pro', status: 'active', source: 'subscription', validUntil: null, cancelAtPeriodEnd: false, features: ['liveShare'] };

// Les modules lisent localStorage à leur création : on les recharge pour chaque test.
async function load() {
  vi.resetModules();
  return import('./entitlements');
}

describe('droits de l\'offre', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('donne aujourd\'hui toutes les fonctions à l\'offre gratuite', async () => {
    const { can, FEATURES, useEntitlementStore } = await load();
    expect(useEntitlementStore.getState().current.plan).toBe('free');
    for (const feature of FEATURES) expect(can(feature), feature).toBe(true);
  });

  it('applique la liste de fonctions d\'une offre, « * » pour toutes', async () => {
    const { allows } = await load();
    expect(allows({ ...PRO, features: ['liveShare'] }, 'liveShare')).toBe(true);
    expect(allows({ ...PRO, features: ['liveShare'] }, 'sync')).toBe(false);
    expect(allows({ ...PRO, features: ['*'] }, 'sync')).toBe(true);
    expect(allows({ ...PRO, features: [] }, 'sync')).toBe(false);
  });

  it('une offre échue ne donne plus que les droits de l\'offre gratuite', async () => {
    const { allows, FREE_FEATURES } = await load();
    const lapsed = { ...PRO, features: ['liveShare'], validUntil: 1_000 };
    expect(allows(lapsed, 'liveShare', 500)).toBe(true);
    expect(allows(lapsed, 'sync', 500)).toBe(false);
    for (const feature of FREE_FEATURES) expect(allows(lapsed, feature, 2_000), feature).toBe(true);
  });

  it('garde les droits reçus pour le prochain démarrage, hors ligne, et les efface à la déconnexion', async () => {
    const first = await load();
    first.applyEntitlements(PRO);
    expect(first.can('liveShare')).toBe(true);
    expect(first.can('sync')).toBe(false);

    const restarted = await load();
    expect(restarted.useEntitlementStore.getState().current).toMatchObject({ plan: 'pro', features: ['liveShare'] });
    expect(restarted.can('sync')).toBe(false);

    restarted.applyEntitlements(null);
    expect(restarted.useEntitlementStore.getState().current.plan).toBe('free');
    const again = await load();
    expect(again.useEntitlementStore.getState().current.plan).toBe('free');
  });

  it('ignore un cache abîmé', async () => {
    localStorage.setItem('offroad:entitlements', '{pas du json');
    const { useEntitlementStore } = await load();
    expect(useEntitlementStore.getState().current.plan).toBe('free');
  });
});
