import { afterEach, describe, expect, it } from 'vitest';
import de from './de';
import en from './en';
import { format, installDictionary, t } from './i18n';
import it_ from './it';

// Textes passés à t() par une variable : les clés sont écrites ailleurs et doivent aussi être traduites.
const DYNAMIC = ['Urgences (Europe)', 'Ambulance (Suisse)', 'Rega, secours aérien (Suisse)', 'SAMU (France)'];

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/i18n/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function usedKeys(): string[] {
  const keys = new Set<string>(DYNAMIC);
  for (const text of Object.values(SOURCES)) {
    for (const m of text.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1]!.replace(/\\'/g, "'"));
    for (const m of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]!.replace(/\\"/g, '"'));
  }
  return [...keys];
}

const variables = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe.each([['allemand', de], ['italien', it_], ['anglais', en]])('dictionnaire %s', (_name, dictionary) => {
  const keys = usedKeys();

  it('traduit tous les textes passés à t()', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(keys.filter((key) => !dictionary[key])).toEqual([]);
  });

  it('garde les mêmes variables que le texte français et ne contient aucune clé inutilisée', () => {
    expect(Object.entries(dictionary).filter(([key, text]) => variables(key) !== variables(text)).map(([key]) => key)).toEqual([]);
    expect(Object.keys(dictionary).filter((key) => !keys.includes(key))).toEqual([]);
  });
});

describe('t', () => {
  afterEach(() => installDictionary('fr', {}));

  it('rend le texte français quand rien n\'est traduit, variables remplacées', () => {
    installDictionary('fr', {});
    expect(t('Bonjour {name}', { name: 'Anne' })).toBe('Bonjour Anne');
  });

  it('traduit, avec variables, et garde le français pour une clé absente', () => {
    installDictionary('en', { 'Dans {min} min.': 'In {min} min.' });
    expect(t('Dans {min} min.', { min: 5 })).toBe('In 5 min.');
    expect(t('Inconnu')).toBe('Inconnu');
  });

  it('laisse une variable non fournie telle quelle', () => {
    expect(format('a {x} b {y}', { x: 1 })).toBe('a 1 b {y}');
  });
});
