import { describe, expect, it } from 'vitest';
import { crashMessage, redact } from './crashReport';

describe('redact', () => {
  it('retire coordonnées, adresses électroniques et identifiants de suivi', () => {
    expect(redact('lat 47.12345 lng 7.123456')).toBe('lat <nombre> lng <nombre>');
    expect(redact('contact moi@example.org ici')).toBe('contact <adresse> ici');
    expect(redact('https://x.test/live.html#AAAAAAAAAAAAAAAAAAAAAA,BBBBBBBBBBBBBBBBBBBBBB')).toBe('https://x.test/live.html#<id>');
  });

  it('garde les nombres ordinaires', () => {
    expect(redact('ligne 42, version 0.2.0, 3.14')).toBe('ligne 42, version 0.2.0, 3.14');
  });
});

describe('crashMessage', () => {
  it('résume l\'erreur, sa pile et les composants, sans données personnelles, et borne la taille', () => {
    const error = new TypeError('position 47.123456 introuvable');
    const text = crashMessage(error, '\n    at Carte\n    at App');
    expect(text.startsWith('TypeError: position <nombre> introuvable')).toBe(true);
    expect(text).toContain('Composants :');
    expect(crashMessage(new Error('x'.repeat(5000))).length).toBeLessThanOrEqual(2000);
  });

  it('accepte une valeur qui n\'est pas une erreur', () => {
    expect(crashMessage('boom')).toContain('boom');
  });
});
