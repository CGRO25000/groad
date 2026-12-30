import { describe, expect, it } from 'vitest';
import { alertText, cleanPhone, nextTimeOfDay, osmLink, whatsappUrl } from './alertMessage';

describe('cleanPhone', () => {
  it('garde les chiffres et le + initial', () => {
    expect(cleanPhone('+41 79 123 45 67')).toBe('+41791234567');
    expect(cleanPhone('079/123.45.67')).toBe('0791234567');
  });
  it('refuse ce qui n\'est pas un numéro', () => {
    expect(cleanPhone('12')).toBe('');
    expect(cleanPhone('abc')).toBe('');
    expect(cleanPhone('1234567890123456')).toBe('');
  });
});

describe('alertText', () => {
  const base = { name: 'Marie', position: { lat: 47.1234, lng: 7.1234, at: 1_000_000 }, liveUrl: 'https://x.test/live.html#abc', returnBy: null, now: 1_000_000 + 5 * 60_000 };

  it('décrit la chute avec la position, le lien OpenStreetMap et le suivi', () => {
    const text = alertText({ ...base, reason: 'crash' });
    expect(text).toContain('Marie a peut-être fait une chute');
    expect(text).toContain('il y a 5 min');
    expect(text).toContain(osmLink(47.1234, 7.1234));
    expect(text).toContain('47.12340, 7.12340');
    expect(text).toContain('https://x.test/live.html#abc');
  });

  it('dit que la position est inconnue sans GPS et omet le lien de suivi absent', () => {
    const text = alertText({ ...base, reason: 'manual', position: null, liveUrl: null });
    expect(text).toContain('Position GPS inconnue.');
    expect(text).not.toContain('Suivi en direct');
  });

  it('nomme l\'heure de retour pour la minuterie', () => {
    const text = alertText({ ...base, reason: 'timer', returnBy: Date.UTC(2026, 0, 1, 12, 0) });
    expect(text).toContain('devait être rentré');
  });

  it('prend un nom par défaut', () => {
    expect(alertText({ ...base, name: ' ', reason: 'crash' })).toContain('Un utilisateur de Groad');
  });

  it('cite le numéro des secours du pays, 112 par défaut', () => {
    expect(alertText({ ...base, reason: 'manual' })).toContain('alertez les secours (112)');
    expect(alertText({ ...base, reason: 'manual', emergency: '911' })).toContain('alertez les secours (911)');
  });
});

describe('liens', () => {
  it('WhatsApp ne garde que les chiffres du numéro', () => {
    expect(whatsappUrl('+41791234567', 'a b')).toBe('https://wa.me/41791234567?text=a%20b');
  });
});

describe('nextTimeOfDay', () => {
  const noon = new Date(2026, 5, 10, 12, 0, 0).getTime();
  it('prend aujourd\'hui si l\'heure est à venir', () => {
    expect(new Date(nextTimeOfDay('18:30', noon)!).getDate()).toBe(10);
  });
  it('passe à demain si l\'heure est passée', () => {
    expect(new Date(nextTimeOfDay('08:00', noon)!).getDate()).toBe(11);
  });
  it('refuse une saisie invalide', () => {
    expect(nextTimeOfDay('25:00', noon)).toBeNull();
    expect(nextTimeOfDay('abc', noon)).toBeNull();
  });
});
