import { describe, expect, it } from 'vitest';
import { LOW_BATTERY, saverActive } from './power';

describe('saverActive', () => {
  it('suit le réglage « toujours » et « jamais » quelle que soit la batterie', () => {
    expect(saverActive('on', 1, true)).toBe(true);
    expect(saverActive('off', 0.01, false)).toBe(false);
  });

  it('en automatique, s\'active sous le seuil hors charge seulement', () => {
    expect(saverActive('auto', LOW_BATTERY, false)).toBe(true);
    expect(saverActive('auto', 0.5, false)).toBe(false);
    expect(saverActive('auto', 0.1, true)).toBe(false);
    expect(saverActive('auto', null, false)).toBe(false);
  });
});
