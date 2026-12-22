import { afterEach, describe, expect, it, vi } from 'vitest';
import { haversineM } from '@/lib/geo';
import { classifyWayTags, fetchLeg, isValidRouterUrl, normalizeRouterUrl, parseBrouterGeoJson, RoutingError } from './brouter';
import { isMotorized, profileKey, profileSpec, snapTerrain, supportsTerrain } from './profiles';

describe('classifyWayTags', () => {
  it.each([
    ['highway=primary cycleway:both=lane', 'road'],
    ['highway=residential surface=asphalt', 'road'],
    ['highway=unclassified', 'road'],
    ['highway=track surface=asphalt tracktype=grade1', 'road'],
    ['highway=tertiary surface=paving_stones', 'road'],
    ['highway=residential surface=sett', 'cobble'],
    ['highway=track tracktype=grade3 surface=gravel', 'gravel'],
    ['highway=unclassified surface=gravel', 'gravel'],
    ['highway=track surface=compacted tracktype=grade2', 'gravel'],
    ['highway=track tracktype=grade2', 'gravel'],
    ['highway=track tracktype=grade1', 'gravel'],
    ['highway=unclassified tracktype=grade1', 'road'],
    ['highway=track', 'track'],
    ['highway=track tracktype=grade3', 'track'],
    ['highway=track tracktype=grade4 surface=grass', 'track'],
    ['highway=tertiary surface=dirt', 'track'],
    ['highway=track surface=ground tracktype=grade2', 'track'],
    ['highway=unclassified tracktype=grade3', 'track'],
    ['highway=track tracktype=grade5', 'rough'],
    ['highway=track surface=sand', 'rough'],
    ['highway=track surface=ground smoothness=very_bad', 'rough'],
    ['highway=track surface=gravel smoothness=horrible', 'rough'],
    ['highway=track surface=rock', 'rough'],
    ['highway=path surface=ground', 'path'],
    ['highway=bridleway', 'path'],
    ['highway=footway surface=paved', 'path'],
  ])('classe « %s » comme %s', (tags, expected) => {
    expect(classifyWayTags(tags)).toBe(expected);
  });
});

describe('parseBrouterGeoJson', () => {
  const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags'];
  const response = {
    features: [
      {
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.1, 47.2, 600],
            [7.1, 47.2, 600],
            [7.101234567, 47.2012345, 610],
            [7.103, 47.203, 620],
          ],
        },
        properties: {
          'track-length': '1500',
          messages: [
            header,
            ['0', '0', '600', '1000', '0', '0', '0', '0', '0', 'highway=track surface=gravel'],
            ['0', '0', '620', '300', '0', '0', '0', '0', '0', 'highway=residential surface=asphalt'],
            ['0', '0', '620', '200', '0', '0', '0', '0', '0', 'highway=path'],
          ],
        },
      },
    ],
  };

  it('arrondit les coordonnées et supprime les doublons', () => {
    const leg = parseBrouterGeoJson(response);
    expect(leg.coords).toEqual([
      [7.1, 47.2],
      [7.10123, 47.20123],
      [7.103, 47.203],
    ]);
  });

  it('calcule la répartition par type de voie', () => {
    const leg = parseBrouterGeoJson(response);
    expect(leg.split).toEqual({ road: 300, track: 0, path: 200, gravel: 1000 });
    expect(leg.distanceM).toBe(1500);
  });

  it('note où commence chaque type de voie le long du tronçon', () => {
    const leg = parseBrouterGeoJson(response);
    expect(leg.surface).toEqual([
      [0, 'gravel'],
      [1000, 'road'],
      [1300, 'path'],
    ]);
  });

  it('conserve les indications du moteur à leur position même si les coordonnées sont dédupliquées', () => {
    const withHints = structuredClone(response) as typeof response & { features: { properties: { voicehints?: number[][] } }[] };
    withHints.features[0].properties.voicehints = [[2, 6, 0, 120, 34]];
    const leg = parseBrouterGeoJson(withHints);
    expect(leg).toMatchObject({ maneuvers: [{ lngLat: [7.10123, 47.20123], command: 6, exit: 0, angle: 34 }] });
    expect(leg.maneuvers?.[0].distanceM).toBeCloseTo(haversineM([7.1, 47.2], [7.10123, 47.20123]), 5);
  });

  it('revient au guidage géométrique si les indications sont invalides', () => {
    const invalid = structuredClone(response) as typeof response & { features: { properties: { voicehints?: number[][] } }[] };
    invalid.features[0].properties.voicehints = [[2, 6, 0, 120, 34], [99, 5, 0, 0, 90]];
    expect(parseBrouterGeoJson(invalid).maneuvers).toBeUndefined();
    invalid.features[0].properties.voicehints = [];
    expect(parseBrouterGeoJson(invalid).maneuvers).toEqual([]);
  });

  it('fusionne les voies consécutives de même type', () => {
    const twoGravels = structuredClone(response);
    twoGravels.features[0].properties.messages.splice(2, 0, ['0', '0', '600', '50', '0', '0', '0', '0', '0', 'highway=track tracktype=grade2']);
    const leg = parseBrouterGeoJson(twoGravels);
    expect(leg.surface.map(([, kind]) => kind)).toEqual(['gravel', 'road', 'path']);
  });

  it('signale l’absence de chemin', () => {
    expect(() => parseBrouterGeoJson({ features: [] })).toThrow(RoutingError);
    expect(() => parseBrouterGeoJson(null)).toThrow(RoutingError);
  });
});

describe('profils de routage', () => {
  it('arrondit la préférence terrain par pas de 10', () => {
    expect(snapTerrain(63)).toBe(60);
    expect(snapTerrain(-5)).toBe(0);
    expect(snapTerrain(120)).toBe(100);
  });

  it('génère des profils personnalisés pour les véhicules à moteur', () => {
    const spec = profileSpec('4x4', 70);
    expect(spec).toMatchObject({ key: 'm:car:70' });
    expect('custom' in spec && spec.custom.kind).toBe('car');
    expect('custom' in spec && spec.custom.text).toContain('assign turnInstructionMode = 2');
    expect(profileKey('moto', 70)).toBe('m:moto:70');
    expect(profileKey('4x4', 20)).toBe('m:car:20');
  });

  it('utilise un profil prédéfini échelonné pour le VTT', () => {
    expect(profileSpec('vtt', 0)).toEqual({ key: 'b:fastbike', builtin: 'fastbike' });
    expect(profileSpec('vtt', 30)).toEqual({ key: 'b:trekking', builtin: 'trekking' });
    expect(profileSpec('vtt', 60)).toEqual({ key: 'b:gravel', builtin: 'gravel' });
    expect(profileSpec('vtt', 100)).toEqual({ key: 'b:mtb', builtin: 'mtb' });
    expect(profileKey('vtt', 40)).toBe(profileKey('vtt', 30));
  });

  it('n’a qu’un profil pour la randonnée', () => {
    expect(profileKey('rando', 0)).toBe(profileKey('rando', 100));
    expect(supportsTerrain('rando')).toBe(false);
    expect(supportsTerrain('4x4')).toBe(true);
  });

  it('distingue les véhicules à moteur', () => {
    expect(isMotorized('moto')).toBe(true);
    expect(isMotorized('vtt')).toBe(false);
    expect(isMotorized('rando')).toBe(false);
  });
});

describe('requête de routage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('demande les indications au serveur', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ features: [{ geometry: { type: 'LineString', coordinates: [[7, 47], [7.01, 47.01]] }, properties: {} }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await fetchLeg([7, 47], [7.01, 47.01], { key: 'bike', builtin: 'trekking' }, 'https://router.example', new AbortController().signal);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.searchParams.get('turnInstructionMode')).toBe('2');
  });
});

describe('adresse du serveur', () => {
  it('valide et normalise', () => {
    expect(isValidRouterUrl('https://brouter.de/brouter')).toBe(true);
    expect(isValidRouterUrl('http://localhost:17777/brouter')).toBe(true);
    expect(isValidRouterUrl('ftp://exemple.org')).toBe(false);
    expect(isValidRouterUrl('pas une url')).toBe(false);
    expect(normalizeRouterUrl(' https://brouter.de/brouter/// ')).toBe('https://brouter.de/brouter');
  });
});
