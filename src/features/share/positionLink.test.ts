import { describe, expect, it } from 'vitest';
import { directionsUrl, positionFromHash, positionUrl } from './positionLink';

describe('lien de position', () => {
  it('met la position dans le fragment de la page de suivi', () => {
    const url = positionUrl('https://groad.example', '/', { lat: 47.196781, lng: 7.179731, accuracyM: 8.4, at: 1_735_561_920_500, name: 'Clément' });
    expect(url).toBe('https://groad.example/live.html#pos=47.19678,7.17973,8,1735561921&n=Cl%C3%A9ment');
  });

  it('se relit tel qu’il a été écrit', () => {
    const url = positionUrl('https://groad.example', '/', { lat: -33.8688, lng: 151.2093, accuracyM: 25, at: 1_735_561_920_000, name: 'Zoé & Léo' });
    expect(positionFromHash(new URL(url).hash)).toEqual({ lat: -33.8688, lng: 151.2093, accuracyM: 25, at: 1_735_561_920_000, name: 'Zoé & Léo' });
  });

  it('accepte un lien sans précision, sans heure et sans nom', () => {
    expect(positionFromHash('#pos=47.2,7.1')).toEqual({ lat: 47.2, lng: 7.1, accuracyM: null, at: null, name: '' });
    expect(positionFromHash('#pos=47.2,7.1,12')).toMatchObject({ accuracyM: 12, at: null });
  });

  it('écarte ce qui est hors limites ou mal formé', () => {
    for (const hash of ['', '#', '#pos=', '#pos=91,7', '#pos=47,181', '#pos=a,b', '#pos=47.2', '#pos=47.2,7.1,8,12', '#pos=47.2,7.1,8,1735561920,9', '#pos=<script>', '#r1=AAAA', '#AbCdEfGhIjKlMnOpQrStUv']) {
      expect(positionFromHash(hash), hash).toBeNull();
    }
  });

  it('nettoie et borne le nom', () => {
    expect(positionFromHash(`#pos=47.2,7.1&n=${encodeURIComponent('  Tour\n  du   Jura ')}`)?.name).toBe('Tour du Jura');
    expect(positionFromHash(`#pos=47.2,7.1&n=${'x'.repeat(100)}`)?.name).toHaveLength(40);
  });

  it('propose un itinéraire jusqu’à la position', () => {
    expect(directionsUrl(47.19678, 7.17973)).toBe('https://www.google.com/maps/dir/?api=1&destination=47.19678,7.17973');
  });
});
