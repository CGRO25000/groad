import { beforeAll, describe, expect, it } from 'vitest';
import { looksLikeAddress, parseFallback, parseNominatim, parsePhoton } from '@/features/geocoding/photon';
import { parseBrouterGeoJson } from '@/features/routing/brouter';
import demoCode from '../../public/demo-services.js?raw';

interface Demo {
  photon: (query: string) => unknown;
  nominatim: (query: string) => unknown;
  openMeteo: (query: string) => unknown;
  brouter: (lonlats: string) => unknown;
  answer: (url: string, init: object, options: object, state: object) => { status?: number; network?: boolean; delay: number; body?: string } | null;
}

let demo: Demo;

beforeAll(() => {
  new Function(demoCode).call(globalThis);
  demo = (globalThis as unknown as { GroadDemo: Demo }).GroadDemo;
});

// Les services simulés de l'affichage téléphone doivent rester lisibles par l'application : ces essais les passent dans ses vrais analyseurs.
describe('services simulés (affichage téléphone)', () => {
  it('Photon propose les communes, et la rue sans le numéro', () => {
    expect(parsePhoton(demo.photon('Bienne'))[0]).toMatchObject({ label: 'Bienne', kind: 'city' });
    const [street] = parsePhoton(demo.photon('12 rue du Midi Bienne'));
    expect(street).toMatchObject({ label: 'Rue du Midi', kind: 'address' });
    expect(street.label).not.toMatch(/\d/);
  });

  it('Nominatim donne l’adresse exacte, avec son numéro', () => {
    const [place] = parseNominatim(demo.nominatim('12 rue du Midi Bienne'));
    expect(place).toMatchObject({ label: '12 Rue du Midi', kind: 'address', source: 'nominatim' });
    expect(place.detail).toContain('Bienne');
    expect(looksLikeAddress('12 rue du Midi Bienne')).toBe(true);
  });

  it('Open-Meteo répond avec des villes', () => {
    expect(parseFallback(demo.openMeteo('Besancon'))[0]).toMatchObject({ label: 'Besançon', kind: 'city' });
  });

  it('un itinéraire a ses extrémités, trois types de voie et des indications de virage', () => {
    const leg = parseBrouterGeoJson(demo.brouter('7.1,47.2|7.14,47.21'));
    expect(leg.coords[0]).toEqual([7.1, 47.2]);
    expect(leg.coords.at(-1)).toEqual([7.14, 47.21]);
    expect(leg.surface.map(([, kind]) => kind)).toEqual(['road', 'gravel', 'path']);
    expect(leg.maneuvers).toHaveLength(2);
    expect(leg.distanceM).toBeGreaterThan(3000);
  });

  it('applique le délai et les pannes demandés', () => {
    const state = {};
    expect(demo.answer('https://photon.komoot.io/api/?q=Bienne', {}, { photon: 'down' }, state)).toMatchObject({ network: true });
    expect(demo.answer('https://brouter.de/brouter?lonlats=7,47|7.1,47.1', {}, { router: 'flaky' }, state)).toMatchObject({ status: 503 });
    expect(demo.answer('https://brouter.de/brouter?lonlats=7,47|7.1,47.1', {}, { router: 'flaky' }, state)).toMatchObject({ status: 200 });
    expect(demo.answer('https://brouter.de/brouter?lonlats=7,47|7.1,47.1', {}, { router: 'slow', latencyMs: 300 }, state)?.delay).toBe(8300);
    expect(demo.answer('https://brouter.de/brouter/profile', { method: 'POST' }, {}, state)).toMatchObject({ status: 200 });
  });

  it('laisse passer les autres adresses (cartes, relief)', () => {
    expect(demo.answer('https://tiles.openfreemap.org/planet', {}, {}, {})).toBeNull();
  });
});
