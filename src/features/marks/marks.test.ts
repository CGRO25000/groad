import { describe, expect, it } from 'vitest';
import { MARK_INFO, MARK_KINDS, MAX_MARK_NOTE, sanitizeMark } from './marks';

describe('repères', () => {
  it('décrit chaque type', () => {
    for (const kind of MARK_KINDS) {
      expect(MARK_INFO[kind].label.length).toBeGreaterThan(0);
      expect(MARK_INFO[kind].color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('relit un repère valide', () => {
    expect(sanitizeMark({ id: 'm-1', kind: 'water', lngLat: [7.2, 47.2], note: '  Source  ', at: 5, eleM: 812, accuracyM: 6 })).toEqual({
      id: 'm-1',
      kind: 'water',
      lngLat: [7.2, 47.2],
      note: 'Source',
      at: 5,
      eleM: 812,
      accuracyM: 6,
    });
  });

  it('retombe sur « repère » pour un type inconnu et borne la note', () => {
    const mark = sanitizeMark({ id: 'x', kind: 'nimporte', lngLat: [1, 2], note: 'a'.repeat(MAX_MARK_NOTE + 50), at: -3 });
    expect(mark.kind).toBe('spot');
    expect(mark.note).toHaveLength(MAX_MARK_NOTE);
    expect(mark.at).toBe(0);
  });

  it('refuse les données invalides', () => {
    expect(() => sanitizeMark(null)).toThrow();
    expect(() => sanitizeMark({ id: 'a b', kind: 'spot', lngLat: [1, 2] })).toThrow();
    expect(() => sanitizeMark({ id: 'ok', kind: 'spot', lngLat: [200, 2] })).toThrow();
    expect(() => sanitizeMark({ id: 'ok', kind: 'spot', lngLat: 'x' })).toThrow();
  });
});
