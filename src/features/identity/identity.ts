// Couleur et symbole propres à chaque parcours ou trace, pour le reconnaître d'un coup d'œil dans la liste et sur la carte.

export const IDENTITY_COLORS = [
  '#ef4444',
  '#f97316',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#a16207',
  '#64748b',
] as const;

export type SymbolId = 'mountain' | 'star' | 'heart' | 'bolt' | 'diamond' | 'triangle' | 'hexagon' | 'cross' | 'square' | 'drop';

interface SymbolInfo {
  id: SymbolId;
  label: string;
  // Tracé SVG dans un repère 24 × 24, rempli.
  path: string;
}

export const IDENTITY_SYMBOLS: SymbolInfo[] = [
  { id: 'mountain', label: 'Montagne', path: 'M2 20 9 7l4 6 3-4 6 11z' },
  { id: 'star', label: 'Étoile', path: 'M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5 6.1 20.7l1.2-6.6L2.5 9.5l6.6-.9z' },
  { id: 'heart', label: 'Cœur', path: 'M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.5c0 5.7-8 10.6-8 10.6z' },
  { id: 'bolt', label: 'Éclair', path: 'M13 2 4 14h6l-1 8 9-12h-6z' },
  { id: 'diamond', label: 'Losange', path: 'M12 3 21 12 12 21 3 12z' },
  { id: 'triangle', label: 'Triangle', path: 'M12 4 21 20H3z' },
  { id: 'hexagon', label: 'Hexagone', path: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z' },
  { id: 'cross', label: 'Croix', path: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z' },
  { id: 'square', label: 'Carré', path: 'M6 6h12v12H6z' },
  { id: 'drop', label: 'Goutte', path: 'M12 2.5s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 9.5 12 2.5 12 2.5z' },
];

// Réservé à l'arrivée sur la carte.
export const FINISH_SYMBOL = { id: 'flag', path: 'M6 3h2v18H6zM8 4h11l-2.5 4.5L19 13H8z' } as const;

export interface Identity {
  color: string;
  symbol: SymbolId;
  // Symbole personnel (1 à 2 caractères, par exemple un emoji) : remplace le symbole prédéfini.
  glyph?: string;
  // Logo personnel (petite image carrée en data URL) : remplace le symbole.
  logo?: string;
}

// Au plus deux caractères visibles (un emoji composé compte pour un) ; undefined si le texte est vide.
export function normalizeGlyph(text: string): string | undefined {
  const clean = text.trim();
  if (!clean) return undefined;
  const Segmenter = (Intl as { Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  const parts = Segmenter ? Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(clean), (s) => s.segment) : Array.from(clean);
  return parts.slice(0, 2).join('');
}

// Identifie le dessin d'une pastille : sert de clé aux images de la carte.
export function symbolKey(identity: Identity): string {
  if (identity.logo) return `logo:${hash(identity.logo).toString(36)}`;
  if (identity.glyph) return `glyph:${identity.glyph}`;
  return identity.symbol;
}

export const symbolPath = (id: SymbolId): string => IDENTITY_SYMBOLS.find((s) => s.id === id)?.path ?? IDENTITY_SYMBOLS[0].path;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// Identité des éléments créés avant cette fonction : stable, déduite de l'identifiant.
export function identityOf(item: { id: string; identity?: Identity }): Identity {
  if (item.identity) return item.identity;
  const h = hash(item.id);
  return {
    color: IDENTITY_COLORS[h % IDENTITY_COLORS.length],
    symbol: IDENTITY_SYMBOLS[(h >>> 8) % IDENTITY_SYMBOLS.length].id,
  };
}

// Couleur et symbole les moins utilisés parmi les existants, pour que chaque nouveau parcours se distingue.
export function pickIdentity(used: Identity[]): Identity {
  const least = <T>(options: readonly T[], count: (option: T) => number): T =>
    options.reduce((best, option) => (count(option) < count(best) ? option : best));
  const color = least(IDENTITY_COLORS, (c) => used.filter((u) => u.color === c).length);
  const symbol = least(IDENTITY_SYMBOLS, (s) => used.filter((u) => u.symbol === s.id).length).id;
  return { color, symbol };
}
