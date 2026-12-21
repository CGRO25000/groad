import { describe, expect, it } from 'vitest';
import { ACTIVITY_INFO, normalizeActivity } from './activities';
import { ACTIVITIES } from './types';

describe('véhicules', () => {
  it('ne propose que voiture, moto, vélo et randonnée', () => {
    expect([...ACTIVITIES]).toEqual(['4x4', 'moto', 'vtt', 'rando']);
    expect(ACTIVITIES.map((a) => ACTIVITY_INFO[a].label)).toEqual(['Voiture', 'Moto', 'Vélo', 'Randonnée']);
  });

  it('ramène les anciens véhicules au plus proche et protège des valeurs inconnues', () => {
    expect(normalizeActivity('quad')).toBe('moto');
    expect(normalizeActivity('ssv')).toBe('4x4');
    expect(normalizeActivity('vtt')).toBe('vtt');
    expect(normalizeActivity('rando')).toBe('rando');
    expect(normalizeActivity('tractor')).toBe('4x4');
    expect(normalizeActivity(undefined)).toBe('4x4');
  });
});
