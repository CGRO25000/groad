import { describe, expect, it } from 'vitest';
import { CloudError } from './rpc';
import { checkBirthYear, detailsPatch, emptyDetails, isMissingFunction, legalAccepted, parseEntitlements, parseOnlineProfile, profileMessage } from './profileApi';

const payload = {
  email: 'moi@example.org',
  displayName: 'Camille',
  createdAt: 1_760_000_000_000,
  details: { birthYear: 1985, gender: 'female', country: 'CH', activities: ['moto', '4x4', 'jet'], ridingFrequency: 'weekly', purposes: ['sport', 'x'] },
  consents: { terms: { version: '2026-12-30', at: 5 }, privacy: { version: '2026-12-30', at: 6 }, age: { at: 7 }, analytics: true, demographics: true, marketing: false },
  entitlements: { plan: 'pro', name: 'Pro', status: 'active', source: 'grant', validUntil: 2_000_000_000_000, cancelAtPeriodEnd: false, features: ['*', 3] },
};

describe('profil en ligne', () => {
  it('lit la réponse de la base et écarte les valeurs inconnues', () => {
    const profile = parseOnlineProfile(payload)!;
    expect(profile.email).toBe('moi@example.org');
    expect(profile.details).toEqual({ birthYear: 1985, gender: 'female', country: 'CH', activities: ['4x4', 'moto'], ridingFrequency: 'weekly', purposes: ['sport'] });
    expect(profile.consents).toMatchObject({ terms: { version: '2026-12-30', at: 5 }, age: { version: null, at: 7 }, analytics: true, demographics: true, marketing: false });
    expect(profile.entitlements).toEqual({ plan: 'pro', name: 'Pro', status: 'active', source: 'grant', validUntil: 2_000_000_000_000, cancelAtPeriodEnd: false, features: ['*'] });
  });

  it('refuse une réponse qui n\'est pas un profil', () => {
    for (const bad of [null, 'x', 3, [], {}, { ok: true }, { error: 'not_found' }, { details: {}, consents: null }]) expect(parseOnlineProfile(bad), JSON.stringify(bad)).toBeNull();
    const minimal = parseOnlineProfile({ details: {}, consents: {} })!;
    expect(minimal.details).toEqual(emptyDetails());
    expect(minimal.consents).toEqual({ terms: null, privacy: null, age: null, analytics: false, demographics: false, marketing: false });
    expect(minimal.entitlements).toBeNull();
  });

  it('lit les droits avec des valeurs par défaut prudentes', () => {
    expect(parseEntitlements({ plan: 'free' })).toEqual({ plan: 'free', name: 'free', status: 'active', source: 'default', validUntil: null, cancelAtPeriodEnd: false, features: [] });
    expect(parseEntitlements({ plan: 'pro', source: 'inconnue', validUntil: 'demain' })).toMatchObject({ source: 'default', validUntil: null });
    expect(parseEntitlements({ name: 'Pro' })).toBeNull();
    expect(parseEntitlements(null)).toBeNull();
  });

  it('exige les trois accords dans la version en vigueur', () => {
    const profile = parseOnlineProfile(payload)!;
    expect(legalAccepted(profile, '2026-12-30')).toBe(true);
    expect(legalAccepted(profile, '2027-06-01')).toBe(false);
    expect(legalAccepted({ ...profile, consents: { ...profile.consents, age: null } }, '2026-12-30')).toBe(false);
    expect(legalAccepted({ ...profile, consents: { ...profile.consents, terms: null } }, '2026-12-30')).toBe(false);
  });
});

describe('année de naissance', () => {
  const now = new Date('2026-12-30T12:00:00Z');

  it('accepte une année plausible ou rien', () => {
    expect(checkBirthYear('', now)).toEqual({ ok: true, year: null });
    expect(checkBirthYear('  ', now)).toEqual({ ok: true, year: null });
    expect(checkBirthYear(' 1985 ', now)).toEqual({ ok: true, year: 1985 });
    expect(checkBirthYear('1900', now)).toEqual({ ok: true, year: 1900 });
    expect(checkBirthYear('2010', now)).toEqual({ ok: true, year: 2010 });
  });

  it('refuse le faux et les moins de 16 ans', () => {
    for (const bad of ['85', '19850', 'abcd', '1985.5', '1899', '-198']) expect(checkBirthYear(bad, now), bad).toEqual({ ok: false, error: 'invalid' });
    expect(checkBirthYear('2011', now)).toEqual({ ok: false, error: 'too_young' });
    expect(checkBirthYear('2026', now)).toEqual({ ok: false, error: 'too_young' });
  });
});

describe('envoi du profil', () => {
  it('envoie tout le formulaire, les champs vides effaçant la valeur gardée', () => {
    expect(detailsPatch(emptyDetails())).toEqual({ birth_year: null, gender: null, country: null, activities: null, riding_frequency: null, purposes: null });
    expect(detailsPatch({ birthYear: 1990, gender: 'male', country: 'FR', activities: ['vtt'], ridingFrequency: 'daily', purposes: ['sport', 'safety'] })).toEqual({
      birth_year: 1990,
      gender: 'male',
      country: 'FR',
      activities: ['vtt'],
      riding_frequency: 'daily',
      purposes: ['sport', 'safety'],
    });
  });

  it('explique les refus du service en français', () => {
    const error = (code: string, status = 400) => new CloudError(code, code, status);
    expect(profileMessage(error('too_young'))).toContain('16 ans');
    expect(profileMessage(error('consent_required'))).toContain('profil détaillé');
    expect(profileMessage(error('active_subscription', 409))).toContain('abonnement');
    expect(profileMessage(error('rate_limited', 429))).toContain('Trop de demandes');
    expect(profileMessage(error('invalid'))).toContain('refusée');
    expect(profileMessage(error('network', 0))).toContain('injoignable');
    expect(profileMessage(new Error('secret interne'))).not.toContain('secret');
  });

  it('reconnaît une base qui n\'a pas reçu la migration', () => {
    expect(isMissingFunction(new CloudError('Could not find the function', 'PGRST202', 404))).toBe(true);
    expect(isMissingFunction(new CloudError('not_found', 'not_found', 404))).toBe(false);
    expect(isMissingFunction(new Error('x'))).toBe(false);
  });
});
