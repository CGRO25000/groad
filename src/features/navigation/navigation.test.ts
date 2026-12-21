import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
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

  it('annonce par paliers selon le véhicule', () => {
    expect(announceBin(1000, '4x4')).toBeNull();
    expect(announceBin(300, '4x4')).toBe('far');
    expect(announceBin(100, '4x4')).toBe('near');
    expect(announceBin(30, '4x4')).toBe('now');
    expect(announceBin(300, 'rando')).toBeNull();
    expect(announceBin(100, 'rando')).toBe('far');
  });

  it('formule la phrase à dire', () => {
    const turn = instructions[1];
    expect(spokenText(turn, 143, 'near')).toBe('Dans 140 mètres, tournez à droite');
    expect(spokenText(turn, 380, 'far')).toBe('Dans 400 mètres, tournez à droite');
    expect(spokenText(turn, 12, 'now')).toBe('Tournez à droite');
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
