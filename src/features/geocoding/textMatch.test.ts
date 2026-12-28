import { describe, expect, it } from 'vitest';
import { editDistance, matchScore, normalizeText, recoveryQueries, searchWords } from './textMatch';

const score = (query: string, label: string, detail = '') => matchScore(searchWords(query), label, detail);

describe('normalizeText', () => {
  it('retire accents, majuscules et ponctuation', () => {
    expect(normalizeText("L'Auberon — Saint-Imier, Neuchâtel")).toBe('l auberon saint imier neuchatel');
    expect(normalizeText('Œuvre & Straße')).toBe('oeuvre strasse');
  });
});

describe('searchWords', () => {
  it('écarte numéros, codes postaux et pays, et développe les abréviations', () => {
    expect(searchWords('12 rue du Midi, 2502 Bienne Suisse')).toEqual(['rue', 'du', 'midi', 'bienne']);
    expect(searchWords('St Imier')).toEqual(['saint', 'imier']);
  });

  it('garde les chiffres quand la saisie n’est que numérique', () => {
    expect(searchWords('2605')).toEqual(['2605']);
  });
});

describe('editDistance', () => {
  it('compte une inversion de deux lettres pour une faute', () => {
    expect(editDistance('bienne', 'binene')).toBe(1);
    expect(editDistance('bienne', 'biene')).toBe(1);
  });

  it('compte une confusion courante pour une demi-faute', () => {
    expect(editDistance('besanson', 'besancon')).toBe(0.5);
  });
});

describe('matchScore', () => {
  it('donne 1 à un nom identique, sans tenir compte des accents ni des tirets', () => {
    expect(score('neuchatel', 'Neuchâtel')).toBe(1);
    expect(score('st imier', 'Saint-Imier')).toBe(1);
  });

  it('accepte un début de nom (saisie en cours)', () => {
    expect(score('bien', 'Bienne')).toBeGreaterThanOrEqual(0.8);
    expect(score('bien', 'Bienne')).toBeLessThan(1);
  });

  it('ne pénalise ni le numéro de rue ni le pays', () => {
    expect(score('12 rue du Midi Suisse', 'Rue du Midi', 'Mâche, Bienne, Suisse')).toBeGreaterThanOrEqual(0.9);
  });

  it('retrouve un nom malgré une ou deux fautes', () => {
    expect(score('biene', 'Bienne')).toBeGreaterThan(0.6);
    expect(score('besanson', 'Besançon')).toBeGreaterThan(0.7);
    expect(score('mouthier', 'Moutier')).toBeGreaterThan(0.6);
    expect(score('sonsboz', 'Sonceboz')).toBeGreaterThan(score('sonsboz', 'Delémont'));
  });

  it('retrouve un nom saisi à moitié avec une faute', () => {
    expect(score('sonseb', 'Sonceboz')).toBeGreaterThan(0.6);
  });

  it('donne 0 à un nom sans rapport et ne corrige pas les mots très courts', () => {
    expect(score('bienne', 'Lausanne')).toBe(0);
    expect(score('rue', 'Rua')).toBe(0);
  });

  it('cherche aussi dans l’adresse', () => {
    expect(score('rue du midi bienne', 'Rue du Midi', 'Mâche, Bienne')).toBeGreaterThan(0.9);
  });
});

describe('recoveryQueries', () => {
  it('propose le début du dernier mot', () => {
    expect(recoveryQueries('Biene')).toEqual(['Bien']);
    expect(recoveryQueries('rue du Midi')).toEqual(['rue du Mid']);
  });

  it('propose la saisie sans numéro ni pays', () => {
    expect(recoveryQueries('2605 Sonceboz Suisse')).toContain('Sonceboz');
  });

  it('développe les abréviations', () => {
    expect(recoveryQueries('St Imier')).toContain('saint imier');
    expect(recoveryQueries('Sonceboz CH')).not.toContain('sonceboz chemin');
  });

  it('réduit le mot le plus long à son début', () => {
    expect(recoveryQueries('Besanson')).toContain('Besan');
  });

  it('ne propose rien pour un mot court', () => {
    expect(recoveryQueries('Aix')).toEqual([]);
  });

  it('n’en propose pas plus de trois', () => {
    expect(recoveryQueries('2605 Sonceboz Suisse').length).toBeLessThanOrEqual(3);
  });
});
