import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import { buildQuickRoute } from '@/features/quicknav/quickRoute';
import { bearingDeg, destinationPoint, haversineM, type LngLat } from '@/lib/geo';
import { announceBin, etaSeconds, hasArrived, nextInstructionIndex, spokenText } from './guidance';
import { buildInstructions, classifyTurn } from './instructions';
import { buildRoutePath, cumulative, pointAt, simplifyLine, snapToPath } from './path';
import type { NavPath } from './types';

const A: LngLat = [7.0, 47.0];

const toPath = (coords: LngLat[], surface: NavPath['surface'] = [], stops: number[] = []): NavPath => {
  const cum = cumulative(coords);
  return { coords, cum, totalM: cum[cum.length - 1], surface, stops };
};

// Trajet composé d'étapes (cap, longueur) à partir de A.
const walk = (...legs: [bearing: number, lengthM: number][]): LngLat[] => {
  const coords: LngLat[] = [A];
  for (const [bearing, length] of legs) coords.push(destinationPoint(coords[coords.length - 1], bearing, length));
  return coords;
};

const turns = (path: NavPath) => buildInstructions(path).filter((i) => i.kind === 'turn');

describe('classifyTurn', () => {
  it.each([
    [10, null],
    [-39, null],
    [45, 'slight-right'],
    [-45, 'slight-left'],
    [90, 'right'],
    [-90, 'left'],
    [135, 'sharp-right'],
    [-150, 'sharp-left'],
    [175, 'u-turn'],
  ])('un écart de %i° donne %s', (delta, expected) => {
    expect(classifyTurn(delta)).toBe(expected);
  });
});

describe('buildInstructions', () => {
  it.each([
    [1, 0, 'Continuez tout droit'],
    [2, 0, 'Tournez à gauche'],
    [3, 0, 'Légèrement à gauche'],
    [4, 0, 'Virage serré à gauche'],
    [5, 0, 'Tournez à droite'],
    [6, 0, 'Légèrement à droite'],
    [7, 0, 'Virage serré à droite'],
    [8, 0, 'Restez à gauche'],
    [9, 0, 'Restez à droite'],
    [10, 0, 'Demi-tour'],
    [11, 0, 'Demi-tour'],
    [13, 2, 'Au rond-point, prenez la 2e sortie'],
    [14, -1, 'Au rond-point, prenez la 1re sortie'],
    [15, 0, 'Demi-tour'],
    [16, 0, 'Suivez le tracé en ligne droite'],
    [17, 0, 'Prenez la sortie à gauche'],
    [18, 0, 'Prenez la sortie à droite'],
  ])('interprète le code BRouter %i et la sortie %i', (command, exit, expected) => {
    const path = toPath(walk([0, 1000]));
    path.maneuvers = [{ lngLat: pointAt(path, 500), distanceM: 500, command, exit, angle: 0 }];
    path.fallbackRanges = [];
    expect(turns(path).map((instruction) => instruction.text)).toEqual([expected]);
  });
  it('utilise les intersections du moteur, même lorsque le tracé reste presque droit', () => {
    const path = toPath(walk([0, 500], [5, 500]));
    path.maneuvers = [
      { lngLat: path.coords[1], distanceM: path.cum[1], command: 8, exit: 0, angle: -5 },
      { lngLat: pointAt(path, 700), distanceM: 700, command: 1, exit: 0, angle: 0 },
    ];
    path.fallbackRanges = [];
    expect(turns(path).map((instruction) => instruction.text)).toEqual(['Restez à gauche', 'Continuez tout droit']);
  });

  it('annonce la sortie d’un rond-point et ne double pas les virages géométriques', () => {
    const path = toPath(walk([0, 500], [90, 500]));
    path.maneuvers = [{ lngLat: path.coords[1], distanceM: path.cum[1], command: 13, exit: 3, angle: 90 }];
    path.fallbackRanges = [];
    expect(turns(path)).toHaveLength(1);
    expect(turns(path)[0].text).toBe('Au rond-point, prenez la 3e sortie');
    path.maneuvers[0] = { ...path.maneuvers[0], command: 14, exit: -1 };
    expect(turns(path)[0].text).toBe('Au rond-point, prenez la 1re sortie');
  });

  it('garde la détection géométrique uniquement sur les tronçons anciens', () => {
    const path = toPath(walk([0, 500], [90, 500], [180, 500]));
    path.maneuvers = [{ lngLat: path.coords[1], distanceM: path.cum[1], command: 5, exit: 0, angle: 90 }];
    path.fallbackRanges = [[path.cum[2] - 1, path.totalM]];
    expect(turns(path)).toHaveLength(2);
  });
  it('donne départ, virage à droite et arrivée', () => {
    const path = toPath(walk([0, 500], [90, 500]));
    const list = buildInstructions(path);
    expect(list.map((i) => i.kind)).toEqual(['start', 'turn', 'end']);
    expect(list[1].turn).toBe('right');
    expect(list[1].text).toBe('Tournez à droite');
    expect(list[1].distanceM).toBeCloseTo(500, -1);
    expect(list[2].distanceM).toBeCloseTo(path.totalM, 5);
  });

  it('distingue gauche, légèrement à droite et demi-tour', () => {
    expect(turns(toPath(walk([90, 500], [0, 500])))[0].turn).toBe('left');
    expect(turns(toPath(walk([0, 500], [50, 500])))[0].turn).toBe('slight-right');
    expect(turns(toPath(walk([0, 400], [175, 400])))[0].turn).toBe('u-turn');
  });

  it('ignore une ligne droite et un léger écart', () => {
    expect(turns(toPath(walk([0, 500], [12, 500])))).toHaveLength(0);
  });

  it('ne compte qu’un virage pour une courbe serrée faite de plusieurs sommets', () => {
    // Quart de tour en trois petits changements de cap sur 30 m.
    const path = toPath(walk([0, 500], [30, 10], [60, 10], [90, 500]));
    expect(turns(path)).toHaveLength(1);
    expect(turns(path)[0].turn).toBe('right');
  });

  it('annonce les changements de type de voie, sans les passages très courts', () => {
    const path = toPath(walk([0, 1500]), [
      [0, 'road'],
      [400, 'track'],
      [450, 'road'],
      [900, 'track'],
      [1400, 'path'],
    ]);
    const changes = buildInstructions(path).filter((i) => i.kind === 'surface');
    expect(changes.map((c) => [Math.round(c.distanceM), c.surface])).toEqual([
      [900, 'track'],
      [1400, 'path'],
    ]);
    expect(changes[0].text).toBe('Début de piste');
    expect(changes[1].text).toBe('Début de sentier');
  });

  it('repère les étapes intermédiaires', () => {
    const path = toPath(walk([0, 1000]), [], [500]);
    const via = buildInstructions(path).find((i) => i.kind === 'via');
    expect(via?.text).toBe('Étape 1');
    expect(via?.distanceM).toBe(500);
  });

  it('trie les indications le long du tracé', () => {
    const path = toPath(walk([0, 500], [90, 500]), [[0, 'road'], [200, 'track']], [500]);
    const distances = buildInstructions(path).map((i) => i.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });
});

describe('path', () => {
  it('conserve les indications d’un trajet rapide après raccordement au GPS', () => {
    const start = destinationPoint(A, 0, 30);
    const end = destinationPoint(start, 0, 1000);
    const junction = destinationPoint(start, 0, 500);
    const route = buildQuickRoute({
      from: A, to: end, label: 'Destination', activity: '4x4', terrain: 0, now: 1,
      leg: {
        coords: [start, junction, end], distanceM: 1000, split: { road: 1000, track: 0, path: 0 }, surface: [[0, 'road']],
        maneuvers: [{ lngLat: junction, distanceM: 500, command: 8, exit: 0, angle: -5 }],
      },
    });
    const path = buildRoutePath(route);
    const turn = buildInstructions(path).find((instruction) => instruction.kind === 'turn');
    expect(turn?.text).toBe('Restez à gauche');
    expect(turn?.distanceM).toBeCloseTo(530, 0);
  });

  it('interpole la position à une distance donnée', () => {
    const path = toPath(walk([0, 1000]));
    expect(haversineM(pointAt(path, 250), A)).toBeCloseTo(250, 0);
    expect(pointAt(path, -5)).toEqual(A);
    expect(pointAt(path, 5000)).toEqual(path.coords[1]);
  });

  it('simplifie les points alignés', () => {
    const line = walk([0, 100], [0, 100], [0, 100]);
    expect(simplifyLine(line, 3)).toHaveLength(2);
    expect(simplifyLine(walk([0, 100], [90, 100]), 3)).toHaveLength(3);
  });

  it('assemble un parcours planifié avec ses étapes', () => {
    const B = destinationPoint(A, 0, 500);
    const C = destinationPoint(B, 90, 500);
    const route: Route = {
      id: 'r',
      name: 'x',
      activity: '4x4',
      points: [A, B, C],
      closed: false,
      legs: [
        { coords: [A, B], split: { road: 500, track: 0, path: 0 }, surface: [[0, 'road']] },
        { coords: [B, C], split: { road: 0, track: 500, path: 0 }, surface: [[0, 'track']] },
      ],
      stats: { distanceM: 1000, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
      profile: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const path = buildRoutePath(route);
    expect(path.coords).toEqual([A, B, C]);
    expect(path.stops).toHaveLength(1);
    expect(path.stops[0]).toBeCloseTo(500, -1);
    expect(path.surface.map(([, kind]) => kind)).toEqual(['road', 'track']);
    expect(path.totalM).toBeCloseTo(1000, -1);
  });

  it('situe les manœuvres des tronçons et garde le secours pour les anciennes portions', () => {
    const B = destinationPoint(A, 0, 500);
    const C = destinationPoint(B, 90, 500);
    const maneuver = { lngLat: destinationPoint(B, 90, 200), distanceM: 200, command: 8, exit: 0, angle: -5 };
    const route: Route = {
      id: 'r', name: 'x', activity: '4x4', points: [A, B, C], closed: false,
      legs: [{ coords: [A, B], split: null }, { coords: [B, C], split: null, maneuvers: [maneuver] }],
      stats: { distanceM: 1000, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
      profile: null, createdAt: 1, updatedAt: 1,
    };
    const path = buildRoutePath(route);
    expect(path.maneuvers?.[0].distanceM).toBeCloseTo(700, 0);
    expect(path.fallbackRanges).toHaveLength(1);
    expect(path.fallbackRanges?.[0][1]).toBeCloseTo(500, 0);
  });
});

describe('snapToPath', () => {
  const north = toPath(walk([0, 1000]));

  it('projette la position sur le tracé et mesure l’écart', () => {
    const onTrack = pointAt(north, 250);
    const pos = destinationPoint(onTrack, 90, 10);
    const progress = snapToPath(north, pos, null);
    expect(progress.distanceM).toBeCloseTo(250, 0);
    expect(progress.offRouteM).toBeCloseTo(10, 0);
  });

  it('donne le cap vers le tracé quand on en est éloigné', () => {
    const pos = destinationPoint(pointAt(north, 500), 270, 80);
    const progress = snapToPath(north, pos, null);
    expect(progress.offRouteM).toBeCloseTo(80, 0);
    expect(progress.bearingToRoute).toBeCloseTo(90, 0);
  });

  it('suit la bonne branche d’un aller-retour grâce à la progression précédente', () => {
    const [start, far] = walk([0, 1000]);
    const outAndBack = toPath([start, far, start]);
    const pos = pointAt(toPath([start, far]), 500);
    expect(snapToPath(outAndBack, pos, 500).distanceM).toBeCloseTo(500, 0);
    expect(snapToPath(outAndBack, pos, 1500).distanceM).toBeCloseTo(1500, 0);
  });

  it('retrouve le tracé plus loin quand la progression locale ne convient plus', () => {
    const long = toPath(walk([0, 3000]));
    const pos = pointAt(long, 1800);
    expect(snapToPath(long, pos, 0).distanceM).toBeCloseTo(1800, 0);
  });
});

describe('guidance', () => {
  const instructions = buildInstructions(toPath(walk([0, 500], [90, 500])));

  it('choisit la prochaine indication, départ exclu', () => {
    expect(nextInstructionIndex(instructions, 0)).toBe(1);
    expect(nextInstructionIndex(instructions, 495)).toBe(1);
    expect(nextInstructionIndex(instructions, 530)).toBe(2);
    expect(nextInstructionIndex(instructions, 5000)).toBe(2);
  });

  it('ne masque pas une intersection proche derrière un changement de surface', () => {
    const path = toPath(walk([0, 500], [90, 500]), [[0, 'road'], [200, 'track']]);
    const list = buildInstructions(path);
    expect(list[nextInstructionIndex(list, 0)].kind).toBe('turn');
  });

  it('passe rapidement à la seconde intersection quand deux manœuvres sont proches', () => {
    const path = toPath(walk([0, 1000]));
    const list = [
      { id: 'start', kind: 'start' as const, distanceM: 0, lngLat: A, text: 'Départ' },
      { id: 'first', kind: 'turn' as const, distanceM: 500, lngLat: pointAt(path, 500), text: 'À gauche' },
      { id: 'second', kind: 'turn' as const, distanceM: 505, lngLat: pointAt(path, 505), text: 'À droite' },
      { id: 'end', kind: 'end' as const, distanceM: 1000, lngLat: pointAt(path, 1000), text: 'Arrivée' },
    ];
    expect(list[nextInstructionIndex(list, 499)].id).toBe('first');
    expect(list[nextInstructionIndex(list, 503)].id).toBe('second');
  });

  it('annonce par paliers selon le véhicule', () => {
    expect(announceBin(1000, '4x4')).toBeNull();
    expect(announceBin(300, '4x4')).toBe('far');
    expect(announceBin(100, '4x4')).toBe('near');
    expect(announceBin(30, '4x4')).toBe('now');
    expect(announceBin(300, 'rando')).toBeNull();
    expect(announceBin(100, 'rando')).toBe('far');
    expect(announceBin(850, '4x4', 36)).toBe('far');
    expect(announceBin(250, '4x4', 36)).toBe('near');
    expect(announceBin(80, '4x4', 36)).toBe('near');
    expect(announceBin(30, '4x4', 36)).toBe('now');
  });

  it('formule la phrase à dire', () => {
    const turn = instructions[1];
    expect(spokenText(turn, 143, 'near')).toBe('Dans 140 mètres, tournez à droite');
    expect(spokenText(turn, 380, 'far')).toBe('Dans 400 mètres, tournez à droite');
    expect(spokenText(turn, 12, 'now')).toBe('Tournez à droite');
    expect(spokenText(turn, 1200, 'far')).toBe('Dans 1,2 kilomètre, tournez à droite');
  });

  it('estime la durée avec la vitesse récente ou à défaut celle de l’activité', () => {
    expect(etaSeconds(10_000, 10, '4x4')).toBe(1000);
    expect(etaSeconds(10_000, null, '4x4')).toBeCloseTo(1800, 0);
    expect(etaSeconds(10_000, 0.2, '4x4')).toBeCloseTo(1800, 0);
  });

  it('détecte l’arrivée sans confondre le départ d’une boucle', () => {
    expect(hasArrived(20, 950, 1000)).toBe(true);
    expect(hasArrived(200, 800, 1000)).toBe(false);
    // Boucle : on se trouve au départ, qui est aussi l’arrivée, sans avoir roulé.
    expect(hasArrived(20, 5, 5000)).toBe(false);
    expect(hasArrived(20, 0, 100)).toBe(true);
  });
});

describe('cap', () => {
  it('utilise la même convention que le reste de l’application', () => {
    expect(bearingDeg(A, destinationPoint(A, 90, 100))).toBeCloseTo(90, 1);
  });
});
