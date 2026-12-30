import { describe, expect, it } from 'vitest';
import { decodeShared, LINK_MAX_CHARS, payloadOfHash } from './shareLink';
import { routeShareText, routeShareUrl } from './shareRoute';

const coords = Array.from({ length: 400 }, (_, i): [number, number] => [7.1 + i * 0.0004, 47.2 + Math.sin(i / 20) * 0.01]);

describe('partage rapide d’un parcours', () => {
  it('compose un lien qui rouvre le parcours dans Groad', () => {
    const url = routeShareUrl('https://groad.example/', { name: 'Balade du dimanche', activity: 'moto', coords });
    expect(url.startsWith('https://groad.example/#r1=')).toBe(true);
    const shared = decodeShared(payloadOfHash(new URL(url).hash)!);
    expect(shared).toMatchObject({ name: 'Balade du dimanche', activity: 'moto' });
    expect(shared.coords[0][0]).toBeCloseTo(coords[0][0], 4);
    expect(shared.coords.at(-1)![1]).toBeCloseTo(coords.at(-1)![1], 4);
  });

  it('reste assez court pour une messagerie', () => {
    const url = routeShareUrl('https://groad.example/', { name: 'Balade', activity: '4x4', coords });
    expect(new URL(url).hash.length).toBeLessThanOrEqual(LINK_MAX_CHARS + 4);
  });

  it('nomme le parcours dans le message', () => {
    expect(routeShareText('Tour du Jura')).toBe('Tour du Jura — parcours Groad');
  });
});
