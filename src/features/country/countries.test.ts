import { describe, expect, it } from 'vitest';
import { CURRENCIES } from '@/features/trips/types';
import { COUNTRIES, COUNTRY_CODES, EMERGENCY_LABELS, countryName, countryOf, countryOptions, currencyFor, emergencyNumbersFor, guessCountry, mainEmergencyNumber, phonePlaceholder } from './countries';

describe('table des pays', () => {
  it('a des entrées cohérentes', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(c.numbers.length).toBeGreaterThan(0);
      expect(c.numbers.map((n) => n.number)).toContain(c.main);
      for (const n of c.numbers) expect(n.number).toMatch(/^\d{2,4}$/);
      expect(CURRENCIES).toContain(c.currency);
      expect(c.dial).toMatch(/^\d{1,3}$/);
      expect(c.center[0]).toBeGreaterThanOrEqual(-180);
      expect(c.center[0]).toBeLessThanOrEqual(180);
      expect(c.center[1]).toBeGreaterThanOrEqual(-90);
      expect(c.center[1]).toBeLessThanOrEqual(90);
      expect(c.zoom).toBeGreaterThan(1);
      expect(c.zoom).toBeLessThan(12);
    }
  });

  it('liste tous les libellés des numéros pour la traduction', () => {
    for (const c of COUNTRIES) for (const n of c.numbers) expect(EMERGENCY_LABELS).toContain(n.label);
    expect(new Set(EMERGENCY_LABELS).size).toBe(EMERGENCY_LABELS.length);
  });
});

describe('réglages dérivés du pays', () => {
  it('donne les numéros de la Suisse, de la France et des États-Unis', () => {
    expect(emergencyNumbersFor('CH').map((n) => n.number)).toEqual(['112', '144', '117', '118', '1414']);
    expect(emergencyNumbersFor('FR').map((n) => n.number)).toEqual(['112', '15', '17', '18']);
    expect(emergencyNumbersFor('US').map((n) => n.number)).toEqual(['911']);
    expect(mainEmergencyNumber('GB')).toBe('999');
    expect(mainEmergencyNumber('US')).toBe('911');
    expect(mainEmergencyNumber('DE')).toBe('112');
  });

  it('retombe sur le 112 sans pays ou avec un pays inconnu', () => {
    for (const code of [null, undefined, '', 'ZZ']) {
      expect(emergencyNumbersFor(code).map((n) => n.number)).toEqual(['112']);
      expect(mainEmergencyNumber(code)).toBe('112');
      expect(countryOf(code)).toBeNull();
    }
  });

  it('choisit la devise du pays, CHF par défaut', () => {
    expect(currencyFor('CH')).toBe('CHF');
    expect(currencyFor('FR')).toBe('EUR');
    expect(currencyFor('GB')).toBe('GBP');
    expect(currencyFor('US')).toBe('USD');
    expect(currencyFor(null)).toBe('CHF');
  });

  it('propose un exemple de numéro avec le bon indicatif', () => {
    expect(phonePlaceholder(null)).toBe('+41 79 123 45 67');
    expect(phonePlaceholder('CH')).toBe('+41 79 123 45 67');
    expect(phonePlaceholder('FR')).toBe('+33 123 456 789');
    expect(phonePlaceholder('US')).toBe('+1 123 456 789');
  });
});

describe('guessCountry', () => {
  it('déduit le pays de la région de la langue', () => {
    expect(guessCountry('fr-CH')).toBe('CH');
    expect(guessCountry('de-AT')).toBe('AT');
    expect(guessCountry('en-gb')).toBe('GB');
    expect(guessCountry('fr_FR')).toBe('FR');
  });

  it('renvoie null sans région ou hors liste', () => {
    expect(guessCountry('fr')).toBeNull();
    expect(guessCountry('en-AU')).toBeNull();
    expect(guessCountry('')).toBeNull();
    expect(guessCountry(undefined)).toBeNull();
  });
});

describe('noms de pays', () => {
  it('traduit le nom du pays', () => {
    expect(countryName('CH', 'fr')).toBe('Suisse');
    expect(countryName('DE', 'en')).toBe('Germany');
  });

  it('trie les options par nom dans la langue', () => {
    const names = countryOptions('fr').map((o) => o.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')));
    expect(names).toHaveLength(COUNTRIES.length);
  });
});
