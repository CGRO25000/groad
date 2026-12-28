// Services en ligne simulés pour l'affichage téléphone (phone.html) et `npm run phone:touch` : adresses, itinéraires et villes, sans Internet.
// Outil d'essai : il n'est pas embarqué dans l'application publiée (voir vite.config.ts).
(function (root) {
  'use strict';

  const PLACES = [
    { name: 'Bienne', alt: ['biel'], lng: 7.2476, lat: 47.1368, postcode: '2502', country: 'Suisse', region: 'Berne' },
    { name: 'Sonceboz-Sombeval', alt: ['sonceboz'], lng: 7.1, lat: 47.2, postcode: '2605', country: 'Suisse', region: 'Berne' },
    { name: 'Neuchâtel', alt: ['neuchatel'], lng: 6.9319, lat: 46.992, postcode: '2000', country: 'Suisse', region: 'Neuchâtel' },
    { name: 'Berne', alt: ['bern'], lng: 7.4474, lat: 46.948, postcode: '3011', country: 'Suisse', region: 'Berne' },
    { name: 'Lausanne', alt: [], lng: 6.6323, lat: 46.5197, postcode: '1003', country: 'Suisse', region: 'Vaud' },
    { name: 'Genève', alt: ['geneve', 'geneva'], lng: 6.1432, lat: 46.2044, postcode: '1204', country: 'Suisse', region: 'Genève' },
    { name: 'Sion', alt: [], lng: 7.359, lat: 46.2293, postcode: '1950', country: 'Suisse', region: 'Valais' },
    { name: 'Besançon', alt: ['besancon'], lng: 6.024, lat: 47.2378, postcode: '25000', country: 'France', region: 'Doubs' },
  ];

  const norm = (text) => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = (text) => norm(text).split(/[^a-z0-9]+/).filter(Boolean);
  const titleCase = (text) => text.replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toUpperCase()).replace(/\b(Du|De|La|Le|Des|Aux|Sur)\b/g, (word) => word.toLowerCase());

  const HOUSE_NUMBER = /(^|[\s,])(\d{1,4})\s?([a-z])?(?=[\s,]|$)/i;

  // Communes dont le nom (ou un début de nom, à partir de trois lettres) apparaît dans la saisie.
  function matchPlaces(tokens) {
    return PLACES.filter((place) => {
      const names = [norm(place.name), ...place.alt].flatMap((n) => n.split(/[^a-z0-9]+/).filter(Boolean).concat([n]));
      return tokens.some((token) => token.length >= 3 && names.some((name) => name.startsWith(token)));
    });
  }

  function hash(text) {
    let h = 7;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return h;
  }

  // Lieux que renverrait un service d'adresses pour cette saisie : communes, ou rue (et numéro) dans une commune.
  function interpret(query) {
    const text = String(query).trim();
    const number = HOUSE_NUMBER.exec(text);
    const tokens = words(text);
    const places = matchPlaces(tokens);
    if (number && /[a-z\u00c0-\u024f]{3,}/i.test(text.replace(number[0], ' '))) {
      const city = places[0] ?? PLACES[0];
      const cityWords = new Set([norm(city.name), ...city.alt].flatMap((n) => n.split(/[^a-z0-9]+/)));
      const street = titleCase(
        text.replace(number[0], ' ').split(/\s+/).filter((word) => word && !cityWords.has(norm(word).replace(/[^a-z0-9]/g, ''))).join(' ').replace(/[,]+/g, ' ').trim(),
      );
      const h = hash(norm(street));
      const at = [city.lng + (((h % 200) - 100) / 100) * 0.004, city.lat + ((((h >>> 8) % 200) - 100) / 100) * 0.003];
      const n = Number(number[2]);
      return { address: { city, street: street || 'Rue du Midi', housenumber: number[2] + (number[3] ? number[3].toLowerCase() : ''), at: [at[0] + n * 0.00005, at[1] + n * 0.00003], streetAt: at } };
    }
    return { cities: places };
  }

  const text = (value) => String(value);

  function photon(query) {
    const found = interpret(query);
    const features = [];
    if (found.address) {
      // Photon trouve la rue mais rarement le numéro : l'adresse exacte vient de Nominatim.
      const { city, street, streetAt } = found.address;
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: streetAt }, properties: { name: street, type: 'street', street, postcode: city.postcode, city: city.name, country: city.country } });
    } else {
      for (const place of found.cities) {
        features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [place.lng, place.lat] }, properties: { name: place.name, type: 'city', postcode: place.postcode, state: place.region, country: place.country } });
      }
    }
    return { type: 'FeatureCollection', features: features.slice(0, 6) };
  }

  function nominatim(query) {
    const found = interpret(query);
    const items = [];
    if (found.address) {
      const { city, street, housenumber, at } = found.address;
      items.push({
        place_id: hash(`${street}${housenumber}${city.name}`),
        lat: text(at[1]), lon: text(at[0]), name: '', addresstype: 'building',
        display_name: `${housenumber}, ${street}, ${city.name}, ${city.country}`,
        address: { house_number: housenumber, road: street, postcode: city.postcode, city: city.name, country: city.country },
      });
    }
    for (const place of found.cities ?? []) {
      items.push({
        place_id: hash(place.name), lat: text(place.lat), lon: text(place.lng), name: place.name, addresstype: 'city', display_name: `${place.name}, ${place.country}`,
        address: { city: place.name, postcode: place.postcode, country: place.country },
      });
    }
    return items.slice(0, 6);
  }

  function openMeteo(query) {
    const places = matchPlaces(words(query));
    return { results: places.map((place, i) => ({ id: 1000 + i, name: place.name, latitude: place.lat, longitude: place.lng, country: place.country, admin1: place.region, postcodes: [place.postcode] })) };
  }

  const M_PER_DEG = 111195;
  const dist = (a, b) => Math.hypot((b[0] - a[0]) * M_PER_DEG * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * M_PER_DEG);

  const SEGMENTS = [
    { share: 0.4, tags: 'highway=secondary surface=asphalt' },
    { share: 0.4, tags: 'highway=track surface=gravel tracktype=grade2' },
    { share: 0.2, tags: 'highway=path surface=ground' },
  ];

  // Itinéraire au format GeoJSON de BRouter : une courbe douce entre les deux points, trois types de voie, deux indications de virage.
  function brouter(lonlats) {
    const [from, to] = String(lonlats).split('|').map((point) => point.split(',').map(Number));
    const count = 41;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1e-6;
    const coordinates = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const bend = Math.sin(Math.PI * t) * Math.sin(Math.PI * t * 3) * 0.06 * length;
      coordinates.push([Math.round((from[0] + dx * t - (dy / length) * bend) * 1e5) / 1e5, Math.round((from[1] + dy * t + (dx / length) * bend) * 1e5) / 1e5, Math.round(500 + 80 * Math.sin(t * Math.PI * 2))]);
    }
    const cumulative = [0];
    for (let i = 1; i < count; i++) cumulative.push(cumulative[i - 1] + dist(coordinates[i - 1], coordinates[i]));
    const meters = Math.max(1, Math.round(cumulative[count - 1]));
    const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'];
    let done = 0;
    const messages = [header];
    SEGMENTS.forEach((segment, i) => {
      const last = i === SEGMENTS.length - 1;
      const part = last ? meters - done : Math.round(meters * segment.share);
      done += part;
      const at = coordinates[Math.min(count - 1, Math.round((done / meters) * (count - 1)))];
      messages.push([text(Math.round(at[0] * 1e6)), text(Math.round(at[1] * 1e6)), text(at[2]), text(part), '0', '0', '0', '0', '0', segment.tags, '', '0', '0']);
    });
    const properties = { 'track-length': text(meters), messages };
    if (meters > 400) properties.voicehints = [[Math.round(count / 3), 5, 0, 120, 90], [Math.round((2 * count) / 3), 2, 0, 90, -90]];
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } }] };
  }

  const json = (body, status) => ({ status: status ?? 200, contentType: 'application/json', body: JSON.stringify(body) });

  // Réponse simulée pour une requête, ou null quand l'adresse n'est pas un service simulé. `options` : { latencyMs, photon, router } ; `state` garde le compte des appels.
  function answer(rawUrl, init, options, state) {
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return null;
    }
    const method = ((init && init.method) || 'GET').toUpperCase();
    const delay = Number((options && options.latencyMs) || 0);

    if (url.host === 'photon.komoot.io') {
      if (options && options.photon === 'down') return { network: true, delay };
      return { delay, ...json(photon(url.searchParams.get('q') ?? '')) };
    }
    if (url.host === 'nominatim.openstreetmap.org') return { delay, ...json(nominatim(url.searchParams.get('q') ?? '')) };
    if (url.host === 'geocoding-api.open-meteo.com') return { delay, ...json(openMeteo(url.searchParams.get('name') ?? '')) };
    if (url.host === 'brouter.de') {
      if (method === 'POST') return { delay, ...json({ profileid: 'custom_demo' }) };
      state.routes = (state.routes ?? 0) + 1;
      const mode = (options && options.router) || 'ok';
      if (mode === 'down' || (mode === 'flaky' && state.routes % 2 === 1)) return { delay, status: 503, contentType: 'text/plain', body: 'Service momentanément indisponible' };
      return { delay: delay + (mode === 'slow' ? 8000 : 0), ...json(brouter(url.searchParams.get('lonlats') ?? '')) };
    }
    return null;
  }

  // Remplace `fetch` de la fenêtre donnée : les services simulés répondent, le reste (tuiles de carte…) passe par le vrai réseau.
  // `options` peut être un objet ou une fonction relue à chaque requête.
  function install(win, options) {
    const original = win.__groadRealFetch || win.fetch.bind(win);
    win.__groadRealFetch = original;
    const state = {};
    win.fetch = function (input, init) {
      const rawUrl = typeof input === 'string' ? input : input && input.href ? input.href : input && input.url ? input.url : String(input);
      const current = typeof options === 'function' ? options() : options;
      const reply = answer(rawUrl, init || {}, current || {}, state);
      if (!reply) return original(input, init);
      const signal = init && init.signal;
      return new Promise((resolve, reject) => {
        const abort = () => reject(new win.DOMException('Aborted', 'AbortError'));
        if (signal && signal.aborted) return abort();
        const timer = setTimeout(() => {
          if (signal) signal.removeEventListener('abort', onAbort);
          if (reply.network) return reject(new win.TypeError('Failed to fetch'));
          resolve(new win.Response(reply.body, { status: reply.status, headers: { 'Content-Type': reply.contentType } }));
        }, reply.delay || 0);
        const onAbort = () => {
          clearTimeout(timer);
          abort();
        };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
      });
    };
    return () => {
      win.fetch = original;
      delete win.__groadRealFetch;
    };
  }

  root.GroadDemo = { install, answer, photon, nominatim, openMeteo, brouter, PLACES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
