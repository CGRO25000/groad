import { describe, expect, it } from 'vitest';
import { ACTIVITY_INFO, normalizeActivity } from './activities';
import { ACTIVITIES, ACTIVITY_ORDER } from './types';

describe('véhicules', () => {
  it('propose voiture, moto, quad, vélo et randonnée, le quad s’ajoutant à la fin des clés codées dans les liens', () => {
    expect([...ACTIVITIES]).toEqual(['4x4', 'moto', 'vtt', 'rando', 'quad']);
    expect(ACTIVITY_ORDER.map((a) => ACTIVITY_INFO[a].label)).toEqual(['Voiture', 'Moto', 'Quad', 'Vélo', 'Randonnée']);
    expect([...ACTIVITY_ORDER].sort()).toEqual([...ACTIVITIES].sort());
  });

  it('ramène le SSV au plus proche et protège des valeurs inconnues', () => {
    expect(normalizeActivity('quad')).toBe('quad');
    expect(normalizeActivity('ssv')).toBe('4x4');
    expect(normalizeActivity('vtt')).toBe('vtt');
    expect(normalizeActivity('rando')).toBe('rando');
    expect(normalizeActivity('tractor')).toBe('4x4');
    expect(normalizeActivity(undefined)).toBe('4x4');
  });
});
