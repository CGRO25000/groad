import { describe, expect, it } from 'vitest';
import { createLock, verifyLock } from './password';

describe('verrou par mot de passe', () => {
  it('accepte le bon mot de passe et refuse les autres', async () => {
    const lock = await createLock('un-mot-de-passe', 1000);
    expect(lock.algo).toBe('pbkdf2-sha256');
    expect(await verifyLock('un-mot-de-passe', lock)).toBe(true);
    expect(await verifyLock('un-mot-de-passe ', lock)).toBe(false);
    expect(await verifyLock('', lock)).toBe(false);
  });

  it('sale chaque empreinte et ne garde pas le mot de passe', async () => {
    const a = await createLock('identique', 1000);
    const b = await createLock('identique', 1000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(JSON.stringify(a)).not.toContain('identique');
  });

  it("refuse sans lever d'erreur une empreinte corrompue", async () => {
    const lock = await createLock('x1234567', 1000);
    expect(await verifyLock('x1234567', { ...lock, salt: '%%%' })).toBe(false);
  });
});
