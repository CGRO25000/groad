import { describe, expect, it } from 'vitest';
import { positionMessage } from '@/features/share/sharePosition';
import { IDENTITY_COLORS, IDENTITY_SYMBOLS, identityOf, normalizeGlyph, pickIdentity, symbolKey, type Identity } from './identity';

describe('identité des parcours', () => {
  it('donne à chaque nouveau parcours la combinaison la moins utilisée', () => {
    const used: Identity[] = [];
    for (let i = 0; i < IDENTITY_COLORS.length; i++) used.push(pickIdentity(used));
    expect(new Set(used.map((u) => u.color)).size).toBe(IDENTITY_COLORS.length);
    expect(new Set(used.map((u) => u.symbol)).size).toBe(IDENTITY_SYMBOLS.length);
  });

  it('déduit une identité stable pour les parcours qui n’en ont pas', () => {
    const a = identityOf({ id: 'abc' });
    expect(identityOf({ id: 'abc' })).toEqual(a);
    expect(IDENTITY_COLORS).toContain(a.color);
    expect(identityOf({ id: 'abc', identity: { color: '#000000', symbol: 'star' } })).toEqual({ color: '#000000', symbol: 'star' });
  });
});

describe('symbole personnalisé', () => {
  it('limite le texte à deux caractères visibles et ignore le vide', () => {
    expect(normalizeGlyph('  ')).toBeUndefined();
    expect(normalizeGlyph('ABC')).toBe('AB');
    expect(normalizeGlyph('🚙🏔️⛺')).toBe('🚙🏔️');
  });

  it('distingue les pastilles par leur dessin', () => {
    const base: Identity = { color: '#ef4444', symbol: 'star' };
    const keys = new Set([
      symbolKey(base),
      symbolKey({ ...base, glyph: 'A1' }),
      symbolKey({ ...base, logo: 'data:image/png;base64,AAAA' }),
      symbolKey({ ...base, logo: 'data:image/png;base64,BBBB' }),
    ]);
    expect(keys.size).toBe(4);
    expect(symbolKey({ ...base, glyph: 'A1', logo: 'data:image/png;base64,AAAA' })).toBe(symbolKey({ ...base, logo: 'data:image/png;base64,AAAA' }));
  });
});

describe('partage de position', () => {
  it('compose un message avec le lien Groad et les coordonnées', () => {
    const link = 'https://groad.example/live.html#pos=47.19678,7.17973,8,1766239500';
    const text = positionMessage(47.196781, 7.179731, 8.4, new Date(2026, 11, 20, 14, 5), link);
    expect(text).toContain('±8 m');
    expect(text.split('\n')[1]).toBe(link);
    expect(text).toContain('Coordonnées : 47.19678, 7.17973');
    expect(text).toContain("Si le lien ne s'ouvre pas : https://maps.google.com/?q=47.19678,7.17973");
  });
});
