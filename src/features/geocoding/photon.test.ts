import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFallback, parsePhoton, searchPlaces } from './photon';

const feature = (properties: Record<string, string>, coordinates: number[] = [7.25, 47.14]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties,
});

describe('parsePhoton', () => {
  it('compose numéro et rue pour une adresse', () => {
    const [place] = parsePhoton({
      features: [feature({ housenumber: '12', street: 'Rue du Midi', postcode: '2500', city: 'Bienne', country: 'Suisse' })],
    });
    expect(place.label).toBe('12 Rue du Midi');
    expect(place.detail).toBe('2500 Bienne, Suisse');
    expect(place.lngLat).toEqual([7.25, 47.14]);
  });

  it('affiche le nom du lieu, avec sa rue en détail', () => {
    const [place] = parsePhoton({
      features: [feature({ name: 'Gare de Bienne', street: 'Place de la Gare', postcode: '2502', city: 'Bienne', country: 'Suisse' })],
    });
    expect(place.label).toBe('Gare de Bienne');
    expect(place.detail).toBe('Place de la Gare, 2502 Bienne, Suisse');
  });

  it('utilise la commune quand il n’y a ni nom ni rue', () => {
    const [place] = parsePhoton({ features: [feature({ city: 'Sonceboz', country: 'Suisse' })] });
    expect(place.label).toBe('Sonceboz');
  });

  it('ignore les résultats sans coordonnées ou sans libellé, et les doublons', () => {
    const places = parsePhoton({
      features: [
        { type: 'Feature', geometry: {}, properties: { name: 'Sans coordonnées' } },
        feature({}),
        feature({ name: 'Col', country: 'Suisse' }),
        feature({ name: 'Col', country: 'Suisse' }, [7.3, 47.2]),
      ],
    });
    expect(places).toHaveLength(1);
    expect(places[0].label).toBe('Col');
  });

  it('tolère une réponse inattendue', () => {
    expect(parsePhoton(null)).toEqual([]);
    expect(parsePhoton({})).toEqual([]);
  });
});

describe('searchPlaces', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('garde les adresses précises de Photon sans appeler le secours', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ features: [feature({ housenumber: '12', street: 'Rue du Midi', city: 'Bienne' })] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const places = await searchPlaces('Rue du Midi', null, new AbortController().signal);
    expect(places[0].label).toBe('12 Rue du Midi');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('ne contacte aucun service quand le navigateur est hors ligne', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(searchPlaces('Besancon', null, new AbortController().signal)).rejects.toThrow('connexion Internet requise');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('propose des villes avec le service de secours lorsque Photon est inaccessible', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ id: 3033123, name: 'Besançon', latitude: 47.25, longitude: 6.02, country: 'France' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Besancon', null, new AbortController().signal);

    expect(places[0]).toMatchObject({ label: 'Besançon', lngLat: [6.02, 47.25] });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[1][0])).toContain('geocoding-api.open-meteo.com');
  });

  it('limite le temps de réponse et classe les villes près de la carte en premier', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [
        { id: 1, name: 'Chaudefontaine', latitude: 49.09, longitude: 4.87, country: 'France', admin2: 'Marne' },
        { id: 2, name: 'Chaudefontaine', latitude: 47.34, longitude: 6.16, country: 'France', admin2: 'Doubs' },
      ] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const pending = searchPlaces('Chaudefontaine', [6.15, 47.34], new AbortController().signal);
    await vi.advanceTimersByTimeAsync(4_000);
    const places = await pending;
    expect(places[0].detail).toContain('Doubs');
    expect(places[0].source).toBe('open-meteo');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('ne transmet rien au secours après annulation', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const pending = searchPlaces('Besancon', null, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('explique la limite du secours lorsque la recherche ne donne rien', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Network error')).mockResolvedValueOnce(new Response('{}', { status: 200 })));
    await expect(searchPlaces('12 rue du Midi', null, new AbortController().signal)).rejects.toThrow('ne trouve que des villes');
  });

  it('ignore les résultats du secours sans coordonnées valides', () => {
    expect(parseFallback({ results: [{ id: 1, name: 'Ville', latitude: 100, longitude: 4 }, { name: 'Sans identifiant' }] })).toEqual([]);
  });
});
