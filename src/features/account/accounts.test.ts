import { describe, expect, it } from 'vitest';
import {
  AccountError,
  activeProfile,
  cleanName,
  createProfile,
  endSession,
  findGoogleProfile,
  hasLegacyData,
  initials,
  isValidEmail,
  loadProfiles,
  markPurged,
  pendingPurge,
  removeNamespaceKeys,
  removeProfile,
  startSession,
  updateProfile,
} from './accounts';
import { ACCOUNTS_KEY, LEGACY_NS, readSessionNs } from './namespace';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

describe('noms et saisies', () => {
  it('nettoie et borne le nom', () => {
    expect(cleanName('  Marie   Dupont ')).toBe('Marie Dupont');
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
  });
  it('calcule les initiales', () => {
    expect(initials('Marie Dupont')).toBe('MD');
    expect(initials('jean')).toBe('JE');
    expect(initials('  ')).toBe('?');
  });
  it('valide une adresse e-mail', () => {
    expect(isValidEmail('a@b.ch')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@c.ch')).toBe(false);
  });
});

describe('registre des profils', () => {
  it('crée un profil avec son propre espace de stockage', () => {
    const storage = new MemoryStorage();
    const a = createProfile(storage, { name: 'Alice', provider: 'local' }, 10, 'aaaa-1111');
    const b = createProfile(storage, { name: 'Bob', provider: 'local' }, 20, 'bbbb-2222');
    expect(a.ns).toBe('groad-aaaa1111');
    expect(b.ns).toBe('groad-bbbb2222');
    expect(loadProfiles(storage).map((p) => p.name)).toEqual(['Alice', 'Bob']);
  });

  it("refuse un nom vide et un second profil pour le même compte Google", () => {
    const storage = new MemoryStorage();
    expect(() => createProfile(storage, { name: '   ', provider: 'local' })).toThrow(AccountError);
    createProfile(storage, { name: 'G', provider: 'google', googleSub: 's1' });
    expect(() => createProfile(storage, { name: 'G2', provider: 'google', googleSub: 's1' })).toThrow(AccountError);
    expect(findGoogleProfile(storage, 's1')?.name).toBe('G');
    expect(findGoogleProfile(storage, 's2')).toBeNull();
  });

  it("reprend l'espace historique une seule fois", () => {
    const storage = new MemoryStorage();
    storage.setItem('offroad:settings', '{}');
    expect(hasLegacyData(storage)).toBe(true);
    const first = createProfile(storage, { name: 'Alice', provider: 'local', adoptLegacy: true });
    expect(first.ns).toBe(LEGACY_NS);
    expect(hasLegacyData(storage)).toBe(false);
    const second = createProfile(storage, { name: 'Bob', provider: 'local', adoptLegacy: true });
    expect(second.ns).not.toBe(LEGACY_NS);
  });

  it('ouvre et ferme une session', () => {
    const storage = new MemoryStorage();
    const profile = createProfile(storage, { name: 'Alice', provider: 'local' }, 10);
    expect(activeProfile(storage)).toBeNull();
    startSession(storage, profile.id, 99);
    expect(activeProfile(storage)?.lastLoginAt).toBe(99);
    expect(readSessionNs(storage)).toBe(profile.ns);
    endSession(storage);
    expect(activeProfile(storage)).toBeNull();
    expect(readSessionNs(storage)).toBeNull();
    expect(() => startSession(storage, 'inconnu')).toThrow(AccountError);
  });

  it('modifie le nom, le verrou et les réponses de configuration', () => {
    const storage = new MemoryStorage();
    const profile = createProfile(storage, { name: 'Alice', provider: 'local' });
    const lock = { algo: 'pbkdf2-sha256' as const, iterations: 1000, salt: 'c2FsdA==', hash: 'aGFzaA==' };
    expect(updateProfile(storage, profile.id, { name: ' Alice B ', lock })?.name).toBe('Alice B');
    expect(loadProfiles(storage)[0].lock).toEqual(lock);
    expect(updateProfile(storage, profile.id, { lock: null })?.lock).toBeUndefined();
    expect(() => updateProfile(storage, profile.id, { name: ' ' })).toThrow(AccountError);
    expect(updateProfile(storage, 'inconnu', { name: 'X' })).toBeNull();
  });

  it("supprime un profil, ferme sa session et file ses données à effacer", () => {
    const storage = new MemoryStorage();
    const a = createProfile(storage, { name: 'Alice', provider: 'local' });
    const b = createProfile(storage, { name: 'Bob', provider: 'local' });
    startSession(storage, a.id);
    removeProfile(storage, a.id);
    expect(loadProfiles(storage).map((p) => p.id)).toEqual([b.id]);
    expect(activeProfile(storage)).toBeNull();
    expect(pendingPurge(storage)).toEqual([a.ns]);
    markPurged(storage, [a.ns]);
    expect(pendingPurge(storage)).toEqual([]);
  });

  it("efface les clés d'un seul espace", () => {
    const storage = new MemoryStorage();
    storage.setItem('groad-aaa:settings', '1');
    storage.setItem('groad-aaa:view', '1');
    storage.setItem('groad-aaaa:settings', '1');
    storage.setItem('groad:accounts', '[]');
    removeNamespaceKeys(storage, 'groad-aaa');
    expect(storage.length).toBe(2);
    expect(storage.getItem('groad-aaaa:settings')).toBe('1');
  });

  it('ignore un registre corrompu ou des entrées invalides', () => {
    const storage = new MemoryStorage();
    storage.setItem(ACCOUNTS_KEY, '{pas du json');
    expect(loadProfiles(storage)).toEqual([]);
    storage.setItem(
      ACCOUNTS_KEY,
      JSON.stringify([
        { id: 'ok', ns: 'groad-ok', name: 'Ok', provider: 'google', picture: 'http://pas-https', setup: { activity: 'ssv', tankL: -4, routingConsent: true } },
        { id: 'mauvais', ns: '../etc', name: 'X' },
        { id: 'sans-nom', ns: 'groad-xx', name: '  ' },
        null,
        'texte',
      ]),
    );
    const [only, ...rest] = loadProfiles(storage);
    expect(rest).toEqual([]);
    expect(only.picture).toBeUndefined();
    expect(only.setup).toMatchObject({ activity: '4x4', routingConsent: true, geocodingConsent: false });
    expect(only.setup?.tankL).toBeUndefined();
  });

  it('garde le pays, la marque et le modèle du véhicule, et écarte un pays inconnu', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      ACCOUNTS_KEY,
      JSON.stringify([
        { id: 'fr', ns: 'groad-fr', name: 'Fr', setup: { country: 'FR', activity: 'moto', make: 'KTM', model: '690 Enduro R' } },
        { id: 'zz', ns: 'groad-zz', name: 'Zz', setup: { country: 'ZZ', make: 42 } },
      ]),
    );
    const [fr, zz] = loadProfiles(storage);
    expect(fr.setup).toMatchObject({ country: 'FR', activity: 'moto', make: 'KTM', model: '690 Enduro R' });
    expect(zz.setup?.country).toBeUndefined();
    expect(zz.setup?.make).toBeUndefined();
  });

  it('conserve la version du consentement de recherche uniquement si elle est reconnue', () => {
    const storage = new MemoryStorage();
    storage.setItem(ACCOUNTS_KEY, JSON.stringify([
      { id: 'old', ns: 'groad-old', name: 'Ancien', setup: { geocodingConsent: true } },
      { id: 'v1', ns: 'groad-v1', name: 'Version 1', setup: { geocodingConsent: true, geocodingConsentVersion: 1 } },
      { id: 'new', ns: 'groad-new', name: 'Nouveau', setup: { geocodingConsent: true, geocodingConsentVersion: 2 } },
    ]));
    const [oldProfile, v1Profile, newProfile] = loadProfiles(storage);
    expect(oldProfile.setup?.geocodingConsentVersion).toBeUndefined();
    expect(v1Profile.setup?.geocodingConsentVersion).toBeUndefined();
    expect(newProfile.setup?.geocodingConsentVersion).toBe(2);
  });

  it("lève une erreur claire quand le stockage refuse l'écriture", () => {
    const storage = new MemoryStorage();
    storage.setItem = () => {
      throw new Error('quota');
    };
    expect(() => createProfile(storage, { name: 'Alice', provider: 'local' })).toThrow(AccountError);
  });
});
