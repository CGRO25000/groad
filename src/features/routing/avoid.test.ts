import { describe, expect, it } from 'vitest';
import { AVOID_FACTOR, avoidKey, avoidSummary, hasAvoid, normalizeAvoid } from './avoid';
import { motorProfile } from './brouterProfile';
import { profileKey, profileSpec } from './profiles';

describe('évitement des péages et autoroutes', () => {
  it('ne garde que les réglages actifs', () => {
    expect(normalizeAvoid({ tolls: true, motorways: false, extra: 1 })).toEqual({ tolls: true });
    expect(normalizeAvoid({ tolls: 'yes' })).toEqual({});
    expect(normalizeAvoid(null)).toEqual({});
    expect(normalizeAvoid('x')).toEqual({});
    expect(hasAvoid({ motorways: true })).toBe(true);
    expect(hasAvoid({ tolls: false, motorways: false })).toBe(false);
    expect(hasAvoid(undefined)).toBe(false);
  });

  it('distingue les calculs par leur clé, sans changer celle des profils sans évitement', () => {
    expect(avoidKey(undefined)).toBe('');
    expect(avoidKey({})).toBe('');
    expect(avoidKey({ tolls: false })).toBe('');
    expect(avoidKey({ tolls: true })).toBe(':nt');
    expect(avoidKey({ tolls: true, motorways: true })).toBe(':nt:nm');
    expect(profileKey('4x4', 70)).toBe('m:car:70');
    expect(profileKey('4x4', 70, 'medium', {})).toBe('m:car:70');
    expect(profileKey('moto', 50, 'hard', { motorways: true })).toBe('m:moto:50:hard:nm');
    expect(profileKey('4x4', 70, 'medium', { tolls: true, motorways: true })).toBe('m:car:70:nt:nm');
  });

  it("n'a aucun effet sur le vélo et la randonnée", () => {
    expect(profileKey('vtt', 60, 'medium', { tolls: true })).toBe(profileKey('vtt', 60));
    expect(profileKey('rando', 60, 'medium', { tolls: true, motorways: true })).toBe('b:hiking-mountain');
    expect(profileSpec('vtt', 60, 'medium', { tolls: true })).toEqual(profileSpec('vtt', 60));
  });

  it('résume les voies évitées', () => {
    expect(avoidSummary({})).toBeNull();
    expect(avoidSummary({ tolls: true })).toBe('sans péages');
    expect(avoidSummary({ tolls: true, motorways: true })).toBe('sans péages, sans autoroutes');
  });

  it('ajoute au profil BRouter un surcoût sur les péages et les autoroutes seulement quand on les évite', () => {
    const plain = motorProfile('car', 70);
    expect(plain).not.toContain('avoidfactor');
    expect(motorProfile('car', 70, 'medium', {})).toBe(plain);

    const tolls = motorProfile('car', 70, 'medium', { tolls: true });
    expect(tolls).toContain(`switch toll=yes ${AVOID_FACTOR}`);
    expect(tolls).not.toContain('ismotorway');
    expect(tolls).toMatch(/multiply avoidfactor\s+\( switch isterrain/);

    const motorways = motorProfile('moto', 70, 'medium', { motorways: true });
    expect(motorways).toContain('assign ismotorway = or highway=motorway|motorway_link motorroad=yes');
    expect(motorways).toContain(`switch ismotorway ${AVOID_FACTOR}`);
    expect(motorways).not.toContain('toll=yes');

    const both = motorProfile('quad', 30, 'easy', { tolls: true, motorways: true });
    expect(both).toContain('toll=yes');
    expect(both).toContain('ismotorway');
    for (const text of [tolls, motorways, both]) {
      expect([...text].filter((c) => c === '(').length).toBe([...text].filter((c) => c === ')').length);
      expect(text).not.toMatch(/undefined|NaN/);
    }
  });

  it('envoie à BRouter un profil différent pour chaque évitement', () => {
    const plain = profileSpec('4x4', 70);
    const tolls = profileSpec('4x4', 70, 'medium', { tolls: true });
    expect(tolls.key).not.toBe(plain.key);
    expect('custom' in tolls && tolls.custom.text).toContain('avoidfactor');
    expect('custom' in plain && plain.custom.text).not.toContain('avoidfactor');
  });
});
