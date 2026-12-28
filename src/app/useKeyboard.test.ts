import { describe, expect, it } from 'vitest';
import { keyboardMetrics } from './useKeyboard';

const base = { layoutHeight: 800, viewportHeight: 800, viewportTop: 0, baselineHeight: 800, fieldFocused: true };

describe('keyboardMetrics', () => {
  it('ne voit pas de clavier tant qu’aucun champ n’est actif', () => {
    expect(keyboardMetrics({ ...base, viewportHeight: 480, fieldFocused: false })).toMatchObject({ open: false, inset: 0 });
  });

  it('reconnaît un clavier qui se superpose à la page (la zone visible rétrécit, la page non)', () => {
    expect(keyboardMetrics({ ...base, viewportHeight: 480 })).toEqual({ open: true, inset: 320, height: 480 });
  });

  it('tient compte du défilement de la zone visible', () => {
    expect(keyboardMetrics({ ...base, viewportHeight: 480, viewportTop: 40 })).toMatchObject({ open: true, inset: 280 });
  });

  it('reconnaît un clavier qui redimensionne la page elle-même, sans rien à réserver', () => {
    expect(keyboardMetrics({ ...base, layoutHeight: 480, viewportHeight: 480 })).toEqual({ open: true, inset: 0, height: 480 });
  });

  it('ignore une barre d’adresse qui se replie', () => {
    expect(keyboardMetrics({ ...base, layoutHeight: 800, viewportHeight: 730 })).toMatchObject({ open: false, inset: 0 });
  });
});
