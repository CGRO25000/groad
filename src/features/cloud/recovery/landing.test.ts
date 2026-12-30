import { describe, expect, it } from 'vitest';
import { parseLanding, passwordMessage } from './landing';

describe('page du compte : liens reçus par e-mail', () => {
  it('lit le type d\'action dans le fragment', () => {
    expect(parseLanding('#access_token=abc&refresh_token=def&type=recovery')).toEqual({ kind: 'recovery', error: null });
    expect(parseLanding('#access_token=abc&type=signup')).toEqual({ kind: 'signup', error: null });
    expect(parseLanding('#type=email_change')).toEqual({ kind: 'email_change', error: null });
    expect(parseLanding('#type=magiclink')).toEqual({ kind: 'magiclink', error: null });
  });

  it('distingue un lien expiré d\'un lien refusé', () => {
    expect(parseLanding('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')).toEqual({ kind: null, error: 'expired' });
    expect(parseLanding('#error=access_denied&error_code=bad_jwt')).toEqual({ kind: null, error: 'denied' });
    expect(parseLanding('', '?error=server_error')).toEqual({ kind: null, error: 'denied' });
  });

  it('ignore ce qui n\'est pas un lien du service', () => {
    expect(parseLanding('')).toEqual({ kind: null, error: null });
    expect(parseLanding('#type=autre')).toEqual({ kind: null, error: null });
    expect(parseLanding('#access_token=seul')).toEqual({ kind: null, error: null });
  });

  it('explique le refus d\'un nouveau mot de passe en français', () => {
    expect(passwordMessage({ code: 'weak_password' })).toContain('trop faible');
    expect(passwordMessage({ code: 'same_password' })).toContain('différent');
    expect(passwordMessage({ code: 'over_request_rate_limit' })).toContain('Trop de tentatives');
    expect(passwordMessage(new Error('secret interne'))).not.toContain('secret');
    expect(passwordMessage(null)).toContain('nouveau');
  });
});
