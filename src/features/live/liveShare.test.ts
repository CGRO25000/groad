import { describe, expect, it } from 'vitest';
import { arrivalMessage, liveShareText } from './liveShare';

describe('texte du partage en direct', () => {
  it('annonce la position seule', () => {
    expect(liveShareText('', false, null)).toBe('suivez ma position en direct');
    expect(liveShareText('Tour du Jura', false, 1)).toBe('Tour du Jura : suivez ma position en direct');
  });

  it('annonce le trajet et l’heure d’arrivée prévue', () => {
    const at = new Date(2026, 11, 20, 17, 42).getTime();
    expect(liveShareText('Tour du Jura', true, at)).toBe('Tour du Jura : suivez mon trajet en direct, arrivée prévue vers 17:42');
    expect(liveShareText('', true, null)).toBe('suivez mon trajet en direct');
  });

  it('écrit le message d’arrivée', () => {
    const at = new Date(2026, 11, 20, 17, 42).getTime();
    expect(arrivalMessage('Tour du Jura', at)).toBe('Bien arrivé à 17:42 (Tour du Jura).');
    expect(arrivalMessage('', at)).toBe('Bien arrivé à 17:42.');
  });
});
