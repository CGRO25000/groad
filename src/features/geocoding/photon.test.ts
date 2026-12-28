import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { looksLikeAddress, parseFallback, parseNominatim, parsePhoton, resetExactGate, searchPlaces } from './photon';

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

  it('distingue adresse, commune et lieu nommé', () => {
    const places = parsePhoton({
      features: [
        feature({ housenumber: '12', street: 'Rue du Midi', city: 'Bienne' }),
        feature({ name: 'Bienne', type: 'city', country: 'Suisse' }, [7.24, 47.13]),
        feature({ name: 'Gare de Bienne', type: 'house', street: 'Place de la Gare', city: 'Bienne' }, [7.23, 47.13]),
        feature({ name: 'Crêt du Chasseral', type: 'other', country: 'Suisse' }, [7.1, 47.1]),
      ],
    });
    expect(places.map((place) => place.kind)).toEqual(['address', 'city', 'address', 'place']);
  });
});

describe('parseNominatim', () => {
  it('compose numéro et rue, code postal et commune', () => {
    const [place] = parseNominatim([
      { place_id: 42, lat: '47.1401', lon: '7.2478', name: '', display_name: '12, Rue du Midi, Bienne, Suisse', addresstype: 'building', address: { house_number: '12', road: 'Rue du Midi', postcode: '2502', city: 'Bienne', country: 'Suisse' } },
    ]);
    expect(place).toMatchObject({ id: 'nominatim:42', label: '12 Rue du Midi', detail: '2502 Bienne, Suisse', kind: 'address', source: 'nominatim' });
    expect(place.lngLat).toEqual([7.2478, 47.1401]);
  });

  it('affiche le nom du lieu avec sa rue en détail', () => {
    const [place] = parseNominatim([
      { place_id: 7, lat: '47.13', lon: '7.24', name: 'Gare de Bienne', address: { road: 'Place de la Gare', postcode: '2502', town: 'Bienne', country: 'Suisse' } },
    ]);
    expect(place.label).toBe('Gare de Bienne');
    expect(place.detail).toBe('Place de la Gare, 2502 Bienne, Suisse');
  });

  it('reconnaît une commune et ignore les résultats invalides', () => {
    const places = parseNominatim([
      { place_id: 1, lat: '47.1', lon: '7.2', name: 'Sonceboz-Sombeval', addresstype: 'village', address: { village: 'Sonceboz-Sombeval', country: 'Suisse' } },
      { place_id: 2, lat: 'x', lon: '7.2', name: 'Sans position' },
      { place_id: 3, lat: '95', lon: '7.2', name: 'Hors limites' },
      null,
    ]);
    expect(places).toHaveLength(1);
    expect(places[0].kind).toBe('city');
    expect(parseNominatim({})).toEqual([]);
  });
});

describe('looksLikeAddress', () => {
  it.each(['12 rue du Midi', 'Rue du Midi 12, Bienne', 'Grand-Rue 3b Sonceboz', '8 avenue de la Gare'])('reconnaît « %s »', (text) => {
    expect(looksLikeAddress(text)).toBe(true);
  });

  it.each(['Bienne', 'Rue du Midi', '12', 'A1'])('ne prend pas « %s » pour une adresse précise', (text) => {
    expect(looksLikeAddress(text)).toBe(false);
  });
});

describe('searchPlaces', () => {
  beforeEach(() => resetExactGate());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const nominatim = (place_id: number, label = 'Rue du Midi') =>
    new Response(JSON.stringify([{ place_id, lat: '47.14', lon: '7.25', address: { house_number: '12', road: label, postcode: '2502', city: 'Bienne', country: 'Suisse' } }]), { status: 200 });

  it('garde les adresses précises de Photon sans appeler le secours', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ features: [feature({ housenumber: '12', street: 'Rue du Midi', city: 'Bienne' })] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const places = await searchPlaces('Rue du Midi', null, new AbortController().signal);
    expect(places[0].label).toBe('12 Rue du Midi');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('propose des villes avec le service de secours lorsque Photon et Nominatim sont inaccessibles', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ id: 3033123, name: 'Besançon', latitude: 47.25, longitude: 6.02, country: 'France' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Besancon', null, new AbortController().signal);

    expect(places[0]).toMatchObject({ label: 'Besançon', lngLat: [6.02, 47.25], kind: 'city' });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(String(fetch.mock.calls[1][0])).toContain('nominatim.openstreetmap.org');
    expect(String(fetch.mock.calls[2][0])).toContain('geocoding-api.open-meteo.com');
  });

  it('donne des adresses exactes quand Photon est inaccessible', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Network error')).mockResolvedValueOnce(nominatim(1));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('12 rue du Midi Bienne', [7.25, 47.14], new AbortController().signal);

    expect(places[0]).toMatchObject({ label: '12 Rue du Midi', kind: 'address' });
    expect(fetch).toHaveBeenCalledTimes(2);
    const url = new URL(String(fetch.mock.calls[1][0]));
    expect(url.searchParams.get('addressdetails')).toBe('1');
    expect(url.searchParams.get('q')).toBe('12 rue du Midi Bienne');
    expect(url.searchParams.get('viewbox')).toBe('6.5500,47.8400,7.9500,46.4400');
  });

  it('interroge d’abord Nominatim pour une adresse exacte demandée', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockResolvedValueOnce(nominatim(5));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('12  rue du Midi', null, new AbortController().signal, { exact: true });

    expect(places[0].label).toBe('12 Rue du Midi');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toContain('nominatim.openstreetmap.org');
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('q')).toBe('12 rue du Midi');
  });

  it('revient à Photon quand Nominatim ne trouve rien', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [feature({ street: 'Rue du Midi', city: 'Bienne' })] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('12 rue du Midi', null, new AbortController().signal, { exact: true });

    expect(places[0].label).toBe('Rue du Midi');
    expect(String(fetch.mock.calls[1][0])).toContain('photon.komoot.io');
  });

  it('espace d’au moins une seconde les requêtes à Nominatim', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(nominatim(9)));
    vi.stubGlobal('fetch', fetch);

    const signal = new AbortController().signal;
    const first = searchPlaces('12 rue du Midi', null, signal, { exact: true });
    const second = searchPlaces('14 rue du Midi', null, signal, { exact: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_200);
    await Promise.all([first, second]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('ne contacte aucun service quand le navigateur est hors ligne', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(searchPlaces('Besancon', null, new AbortController().signal)).rejects.toThrow('connexion Internet requise');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('limite le temps de réponse et classe les villes près de la carte en premier', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }))
      .mockRejectedValueOnce(new TypeError('Network error'))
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
    expect(fetch).toHaveBeenCalledTimes(3);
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
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Network error')).mockResolvedValueOnce(new Response('[]', { status: 200 })).mockResolvedValueOnce(new Response('{}', { status: 200 })));
    await expect(searchPlaces('12 rue du Midi', null, new AbortController().signal)).rejects.toThrow('ne trouve que des villes');
  });

  // Photon simulé : la réponse dépend du texte cherché (aucun résultat pour les autres).
  const photonBy = (answers: Record<string, unknown[]>) =>
    vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify({ features: answers[new URL(String(url)).searchParams.get('q') ?? ''] ?? [] }), { status: 200 })));
  const queriesOf = (fetch: { mock: { calls: unknown[][] } }) => fetch.mock.calls.map((call) => new URL(String(call[0])).searchParams.get('q'));

  it('propose les noms proches d’une faute de frappe', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = photonBy({ Bien: [feature({ name: 'Bienne', type: 'city', country: 'Suisse' }, [7.24, 47.13])] });
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Biene', [7.25, 47.14], new AbortController().signal);

    expect(places[0]).toMatchObject({ label: 'Bienne', kind: 'city', approx: true });
    expect(queriesOf(fetch)).toEqual(['Biene', 'Bien']);
  });

  it('classe d’abord le nom le plus proche de la saisie', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', photonBy({
      Sonsboz: [
        feature({ name: 'Souboz', type: 'district', city: 'Petit-Val', country: 'Suisse' }, [7.24, 47.27]),
        feature({ name: 'Sonceboz', type: 'locality', city: 'Sonceboz-Sombeval', country: 'Suisse' }, [7.18, 47.19]),
        feature({ name: 'Sonsón', type: 'city', country: 'Colombie' }, [-75.3, 5.7]),
      ],
    }));

    const places = await searchPlaces('Sonsboz', null, new AbortController().signal);

    expect(places.map((place) => place.label)).toEqual(['Sonceboz', 'Souboz', 'Sonsón']);
    expect(places.every((place) => place.approx)).toBe(true);
  });

  it('ne cherche aucune variante quand un nom correspond à la saisie', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = photonBy({ Bien: [feature({ name: 'Bienne', type: 'city', country: 'Suisse' })] });
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Bien', null, new AbortController().signal);

    expect(places[0].label).toBe('Bienne');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retire le numéro et le pays quand la saisie complète ne donne rien', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = photonBy({ Sonceboz: [feature({ name: 'Sonceboz-Sombeval', type: 'city', country: 'Suisse' }, [7.18, 47.19])] });
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('2605 Sonceboz Suisse', null, new AbortController().signal);

    expect(places[0].label).toBe('Sonceboz-Sombeval');
    expect(queriesOf(fetch)).toContain('Sonceboz');
  });

  it('place la commune avant les arrêts du même nom et regroupe les quais d’une gare', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', photonBy({
      Bienne: [
        feature({ name: 'Bienne', type: 'house', osm_key: 'railway', osm_value: 'stop', street: 'Place de la Gare', city: 'Bienne', country: 'Suisse' }),
        feature({ name: 'Bienne', type: 'house', osm_key: 'railway', osm_value: 'stop', street: 'Rue Marcelin-Chipot', city: 'Bienne', country: 'Suisse' }),
        feature({ name: 'Bienne', type: 'city', osm_key: 'place', osm_value: 'city', country: 'Suisse' }, [7.24, 47.14]),
      ],
    }));

    const places = await searchPlaces('Bienne', null, new AbortController().signal);

    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({ label: 'Bienne', kind: 'city' });
    expect(places[1].transit).toBe(true);
  });

  it('répond avec les premiers résultats même si les saisies voisines échouent', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [feature({ name: 'Souboz', type: 'district', country: 'Suisse' })] }), { status: 200 }))
      .mockRejectedValue(new TypeError('Network error'));
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Sonsboz', null, new AbortController().signal);

    expect(places.map((place) => place.label)).toEqual(['Souboz']);
  });

  it('propose la commune voisine d’une faute de frappe plutôt qu’un hameau identique très loin (villes de secours)', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn((url: string) => {
      const u = new URL(String(url));
      if (u.host.includes('photon')) return Promise.reject(new TypeError('Network error'));
      if (u.host.includes('nominatim')) return Promise.resolve(new Response('[]', { status: 200 }));
      const name = u.searchParams.get('name');
      const results = name === 'Lausane'
        ? [{ id: 1, name: 'Lausane', latitude: 28.6, longitude: -106.1, country: 'Mexique' }]
        : name === 'Lausan' ? [{ id: 2, name: 'Lausanne', latitude: 46.52, longitude: 6.63, country: 'Suisse' }] : [];
      return Promise.resolve(new Response(JSON.stringify({ results }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetch);

    const places = await searchPlaces('Lausane', [7.25, 47.14], new AbortController().signal);

    expect(places.map((place) => place.label)).toEqual(['Lausanne', 'Lausane']);
    expect(places[0].approx).toBe(true);
  });

  it('ne réessaie pas Photon pendant une pause après un échec', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn((url: string) => {
      const u = String(url);
      if (u.includes('photon')) return Promise.reject(new TypeError('Network error'));
      if (u.includes('nominatim')) return Promise.resolve(new Response('[]', { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify({ results: [{ id: 1, name: 'Lausanne', latitude: 46.52, longitude: 6.63, country: 'Suisse' }] }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;

    await searchPlaces('Lausanne', null, signal);
    const second = searchPlaces('Lausanne', null, signal);
    await vi.advanceTimersByTimeAsync(1_200);
    expect((await second)[0].label).toBe('Lausanne');

    expect(fetch.mock.calls.filter((call) => String(call[0]).includes('photon'))).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(31_000);
    const third = searchPlaces('Lausanne', null, signal);
    await vi.advanceTimersByTimeAsync(1_200);
    await third;
    expect(fetch.mock.calls.filter((call) => String(call[0]).includes('photon'))).toHaveLength(2);
  });

  it('ignore les résultats du secours sans coordonnées valides', () => {
    expect(parseFallback({ results: [{ id: 1, name: 'Ville', latitude: 100, longitude: 4 }, { name: 'Sans identifiant' }] })).toEqual([]);
  });
});
