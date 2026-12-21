import { describe, expect, it } from 'vitest';
import { parseBrouterGeoJson } from './brouter';
import { motorProfile } from './brouterProfile';
import { profileKey, profileSpec } from './profiles';

const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags'];
const row = (lng: number, lat: number, distance: number, wayTags: string, nodeTags = '') => [
  String(Math.round(lng * 1e6)),
  String(Math.round(lat * 1e6)),
  '600',
  String(distance),
  '1000',
  '0',
  '0',
  '0',
  '0',
  wayTags,
  nodeTags,
];

const response = (rows: string[][]) => ({
  features: [
    {
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.0, 47.0],
          [7.0, 47.003],
          [7.0, 47.006],
        ],
      },
      properties: { 'track-length': '670', messages: [header, ...rows] },
    },
  ],
});

describe('passages relevés dans la réponse de BRouter', () => {
  const rows = [
    row(7.0, 47.003, 330, 'highway=residential surface=asphalt'),
    row(7.0, 47.0045, 170, 'highway=track tracktype=grade5 motor_vehicle=agricultural', 'barrier=gate'),
    row(7.0, 47.006, 170, 'highway=track tracktype=grade5 motor_vehicle=agricultural'),
  ];

  it('regroupe les voies dégradées successives et situe la barrière', () => {
    const events = parseBrouterGeoJson(response(rows), '4x4').events ?? [];
    const byKind = Object.fromEntries(events.map((e) => [e.kind, e]));
    expect(Object.keys(byKind).sort()).toEqual(['barrier', 'restriction', 'rough']);

    expect(byKind.rough.level).toBe(2);
    expect(byKind.rough.distanceM).toBe(330);
    expect(byKind.rough.lengthM).toBe(340);
    expect(byKind.restriction.level).toBe(2);
    expect(byKind.restriction.label).toContain('motor_vehicle=agricultural');
    // La barrière est au nœud qui termine le deuxième tronçon.
    expect(byKind.barrier.distanceM).toBe(500);
    expect(byKind.barrier.lngLat).toEqual([7.0, 47.0045]);
  });

  it('tient compte du véhicule : une barrière est banale à pied', () => {
    const events = parseBrouterGeoJson(response(rows), 'rando').events ?? [];
    expect(events.find((e) => e.kind === 'barrier')?.level).toBe(1);
    expect(events.some((e) => e.kind === 'restriction')).toBe(false);
  });

  it('ne signale rien sur une route ordinaire', () => {
    const events = parseBrouterGeoJson(response([row(7.0, 47.006, 670, 'highway=residential surface=asphalt')]), '4x4').events ?? [];
    expect(events).toEqual([]);
  });
});

describe('niveau de difficulté du profil de routage', () => {
  it('garde la clé historique pour « moyen » et distingue les autres niveaux des véhicules à moteur', () => {
    expect(profileKey('4x4', 70)).toBe('m:car:70');
    expect(profileKey('4x4', 70, 'medium')).toBe('m:car:70');
    expect(profileKey('4x4', 70, 'easy')).toBe('m:car:70:easy');
    expect(profileKey('moto', 20, 'hard')).toBe('m:moto:20:hard');
  });

  it('ne change rien pour le VTT et la randonnée, dont les profils sont prédéfinis', () => {
    expect(profileKey('vtt', 60, 'easy')).toBe(profileKey('vtt', 60, 'hard'));
    expect(profileKey('rando', 60, 'easy')).toBe(profileKey('rando', 60, 'hard'));
  });

  it('pénalise davantage les passages dégradés en « facile » qu’en « difficile »', () => {
    const factor = (text: string) => /assign gradefactor =\s+switch highway=path\|bridleway ([\d.]+)/.exec(text)?.[1];
    expect(factor(motorProfile('car', 70, 'easy'))).toBe('3');
    expect(factor(motorProfile('car', 70, 'medium'))).toBe('1.3');
    expect(factor(motorProfile('car', 70, 'hard'))).toBe('1');
    expect(motorProfile('car', 70)).toBe(motorProfile('car', 70, 'medium'));
  });

  it('envoie un profil distinct par niveau', () => {
    const text = (level: 'easy' | 'hard') => {
      const spec = profileSpec('4x4', 70, level);
      return 'custom' in spec ? spec.custom.text : '';
    };
    expect(text('easy')).not.toBe(text('hard'));
  });
});
