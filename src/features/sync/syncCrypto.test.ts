import { describe, expect, it } from 'vitest';
import { decrypt, deriveSecrets, encrypt, fromBase64, generateCode, normalizeCode, toBase64 } from './syncCrypto';

describe('code de synchronisation', () => {
  it('génère 20 caractères non ambigus en 4 groupes de 5', () => {
    const code = generateCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}(-[A-HJKMNP-Z2-9]{5}){3}$/);
    expect(generateCode()).not.toBe(code);
  });

  it('tire sans biais : rejette les octets hors du multiple de l\'alphabet', () => {
    const code = generateCode(() => new Uint8Array([255, 254, 250, 0, 1, 2, 3, 4]));
    expect(code).toBe('ABCDE-ABCDE-ABCDE-ABCDE');
  });

  it('normalise une saisie et refuse un code mal formé', () => {
    expect(normalizeCode('abcde fghjk-mnpqr stuvw')).toBe('ABCDE-FGHJK-MNPQR-STUVW');
    expect(normalizeCode('ABCDE-FGHJK-MNPQR')).toBeNull();
    expect(normalizeCode('ABCDE-FGHJK-MNPQR-STUVO')).toBeNull();
  });
});

describe('chiffrement', () => {
  const code = 'ABCDE-FGHJK-MNPQR-STUVW';

  it('dérive toujours les mêmes secrets d\'un code, et d\'autres pour un autre code', async () => {
    const a = await deriveSecrets(code, 1000);
    const b = await deriveSecrets(code, 1000);
    const c = await deriveSecrets('ABCDE-FGHJK-MNPQR-STUVX', 1000);
    expect(a.id).toBe(b.id);
    expect(a.authKey).toBe(b.authKey);
    expect(a.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.authKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.id).not.toBe(c.id);
    expect(a.authKey).not.toBe(c.authKey);
    expect(a.authKey).not.toContain(a.id);
  });

  it('chiffre puis déchiffre, avec un vecteur différent à chaque fois', async () => {
    const { encKey } = await deriveSecrets(code, 1000);
    const plain = new TextEncoder().encode('{"routes":[1,2,3]}');
    const one = await encrypt(plain.buffer as ArrayBuffer, encKey);
    const two = await encrypt(plain.buffer as ArrayBuffer, encKey);
    expect(one.data).not.toBe(two.data);
    expect(new TextDecoder().decode(await decrypt(one, encKey))).toBe('{"routes":[1,2,3]}');
  });

  it('refuse un mauvais code et des données altérées', async () => {
    const good = await deriveSecrets(code, 1000);
    const bad = await deriveSecrets('ABCDE-FGHJK-MNPQR-STUVX', 1000);
    const sealed = await encrypt(new TextEncoder().encode('secret').buffer as ArrayBuffer, good.encKey);
    await expect(decrypt(sealed, bad.encKey)).rejects.toBeTruthy();
    const bytes = fromBase64(sealed.data);
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    await expect(decrypt({ ...sealed, data: toBase64(bytes) }, good.encKey)).rejects.toBeTruthy();
  });

  it('convertit le base64 sans perte, gros tableaux compris', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});
