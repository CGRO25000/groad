import { describe, expect, it } from 'vitest';
import { GoogleAuthError, decodeJwtPayload, identityFromCredential } from './googleAuth';

const CLIENT = '123-abc.apps.googleusercontent.com';
const NOW = 1_750_000_000_000;

const base64url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function jwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => base64url(JSON.stringify(value));
  return `${part({ alg: 'RS256' })}.${part(claims)}.signature`;
}

const valid = {
  iss: 'https://accounts.google.com',
  aud: CLIENT,
  exp: NOW / 1000 + 600,
  nonce: 'n-1',
  sub: '1234567890',
  name: 'Marie Dupré',
  email: 'Marie@Example.com',
  email_verified: true,
  picture: 'https://lh3.googleusercontent.com/a/photo',
};

const check = { clientId: CLIENT, nonce: 'n-1', now: NOW };

describe('connexion Google', () => {
  it("lit l'identité d'un jeton valide, accents compris", () => {
    expect(identityFromCredential(jwt(valid), check)).toEqual({
      sub: '1234567890',
      name: 'Marie Dupré',
      email: 'marie@example.com',
      picture: 'https://lh3.googleusercontent.com/a/photo',
    });
  });

  it("n'accepte pas un jeton destiné à une autre application, expiré, d'un autre émetteur ou rejoué", () => {
    expect(() => identityFromCredential(jwt({ ...valid, aud: 'autre.apps.googleusercontent.com' }), check)).toThrow(GoogleAuthError);
    expect(() => identityFromCredential(jwt({ ...valid, exp: NOW / 1000 - 1 }), check)).toThrow(/expiré/);
    expect(() => identityFromCredential(jwt({ ...valid, iss: 'https://evil.example' }), check)).toThrow(GoogleAuthError);
    expect(() => identityFromCredential(jwt({ ...valid, nonce: 'autre' }), check)).toThrow(GoogleAuthError);
    expect(() => identityFromCredential(jwt({ ...valid, sub: '' }), check)).toThrow(GoogleAuthError);
  });

  it("écarte un e-mail non vérifié et une photo qui n'est pas en https", () => {
    const identity = identityFromCredential(jwt({ ...valid, email_verified: false, picture: 'http://exemple.ch/p.png' }), check);
    expect(identity.email).toBeUndefined();
    expect(identity.picture).toBeUndefined();
  });

  it('retombe sur un nom de remplacement', () => {
    const { name: _name, ...noName } = valid;
    expect(identityFromCredential(jwt(noName), check).name).toBe('marie');
    expect(identityFromCredential(jwt({ ...noName, email: undefined }), check).name).toBe('Utilisateur Google');
  });

  it('refuse un jeton mal formé', () => {
    expect(() => decodeJwtPayload('abc')).toThrow(GoogleAuthError);
    expect(() => decodeJwtPayload('a.%%%.c')).toThrow(GoogleAuthError);
    expect(() => decodeJwtPayload(`a.${base64url('[1]')}.c`)).toThrow(GoogleAuthError);
  });
});
