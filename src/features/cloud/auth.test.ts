import { describe, expect, it } from 'vitest';
import { authMessage, validateCredentials } from './auth';

describe('comptes en ligne', () => {
  it('explique les erreurs du service en français', () => {
    expect(authMessage({ code: 'invalid_credentials' })).toContain('incorrect');
    expect(authMessage({ code: 'email_not_confirmed' })).toContain('Confirmez');
    expect(authMessage({ code: 'user_already_exists' })).toContain('existe déjà');
    expect(authMessage({ code: 'email_exists' })).toContain('existe déjà');
    expect(authMessage({ code: 'weak_password' })).toContain('trop faible');
    expect(authMessage({ code: 'over_request_rate_limit' })).toContain('Trop de tentatives');
    expect(authMessage({ code: 'signup_disabled' })).toContain('fermées');
    expect(authMessage({ message: 'Failed to fetch' })).toContain('injoignable');
    expect(authMessage({ status: 0 })).toContain('injoignable');
    expect(authMessage(new Error('secret interne'))).not.toContain('secret');
    expect(authMessage(null)).toContain('réessayez');
  });

  it("contrôle l'adresse et la longueur du mot de passe avant tout envoi", () => {
    expect(validateCredentials('pas-une-adresse', 'motdepasse')).toContain('adresse e-mail');
    expect(validateCredentials('moi@example.org', 'court')).toContain('au moins 8');
    expect(validateCredentials('moi@example.org', '12345678')).toBeNull();
  });
});
