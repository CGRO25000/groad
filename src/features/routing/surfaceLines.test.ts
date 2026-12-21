import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import { cumulativeM, destinationPoint, haversineM, interpolateAlong, type LngLat } from '@/lib/geo';
import { routeSurface } from './path';
import { routePieces, splitBySurface, splitTotalM } from './surfaceLines';

const A: LngLat = [7.0, 47.0];
// Ligne droite vers le nord de 1 000 m, un sommet tous les 250 m.
const line: LngLat[] = [0, 250, 500, 750, 1000].map((d) => destinationPoint(A, 0, d));

describe('géométrie le long d’une ligne', () => {
  it('cumule les distances et interpole une position', () => {
    const cum = cumulativeM(line);
    expect(cum[4]).toBeCloseTo(1000, 0);
    expect(haversineM(interpolateAlong(line, cum, 600), A)).toBeCloseTo(600, 0);
    expect(interpolateAlong(line, cum, -10)).toEqual(line[0]);
    expect(interpolateAlong(line, cum, 5000)).toEqual(line[4]);
  });
});

describe('splitBySurface', () => {
  it('découpe la ligne aux changements de type de voie', () => {
    const pieces = splitBySurface(line, [
      [0, 'road'],
      [400, 'track'],
      [900, 'path'],
    ]);
    expect(pieces.map((p) => p.kind)).toEqual(['road', 'track', 'path']);
    // Les portions se suivent sans trou.
    expect(pieces[0].coords.at(-1)).toEqual(pieces[1].coords[0]);
    expect(pieces[1].coords.at(-1)).toEqual(pieces[2].coords[0]);
    expect(pieces[0].coords[0]).toEqual(line[0]);
    expect(pieces[2].coords.at(-1)).toEqual(line[4]);
    expect(haversineM(pieces[1].coords[0], A)).toBeCloseTo(400, 0);
    // Les sommets intermédiaires sont conservés dans la portion qui les contient.
    expect(pieces[1].coords).toContainEqual(line[2]);
    expect(pieces[1].coords).toContainEqual(line[3]);
  });

  it('ramène les distances du moteur à la longueur réelle de la ligne', () => {
    // Le moteur annonce 2 000 m pour une ligne de 1 000 m : une voie qui commence à 1 000 m en commence à 500.
    const pieces = splitBySurface(line, [[0, 'road'], [1000, 'track']], 2000);
    expect(haversineM(pieces[1].coords[0], A)).toBeCloseTo(500, 0);
  });

  it('fusionne deux séquences voisines de même type', () => {
    const pieces = splitBySurface(line, [[0, 'track'], [300, 'track'], [700, 'road']]);
    expect(pieces.map((p) => p.kind)).toEqual(['track', 'road']);
  });

  it('renvoie une portion de type inconnu sans détail de voie', () => {
    expect(splitBySurface(line, [])).toEqual([{ coords: line, kind: null }]);
    expect(splitBySurface([A], [[0, 'road']])).toEqual([]);
  });
});

describe('routePieces', () => {
  const B = destinationPoint(A, 0, 500);
  const C = destinationPoint(B, 90, 500);
  const route: Route = {
    id: 'r',
    name: 'x',
    activity: '4x4',
    points: [A, B, C],
    closed: false,
    legs: [
      { coords: [A, B], split: { road: 200, track: 300, path: 0 }, surface: [[0, 'road'], [200, 'track']] },
      { coords: [B, C], split: null },
    ],
    stats: { distanceM: 1000, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
    profile: null,
    createdAt: 1,
    updatedAt: 1,
  };

  it('découpe chaque tronçon calculé et garde les autres en une portion inconnue', () => {
    expect(routePieces(route).map((p) => p.kind)).toEqual(['road', 'track', null]);
  });

  it('traite un ancien parcours sans tronçons comme une seule portion', () => {
    expect(routePieces({ ...route, legs: undefined }).map((p) => p.kind)).toEqual([null]);
  });

  it('ramène les types de voie du parcours complet à la longueur stockée', () => {
    expect(splitTotalM(route.legs![0].split)).toBe(500);
    const runs = routeSurface({
      ...route,
      legs: [{ coords: [A, B], split: { road: 250, track: 250, path: 0 }, surface: [[0, 'road'], [250, 'track']] }],
    });
    // 500 m de moteur pour 500 m de tracé : pas de décalage.
    expect(runs[1][0]).toBeCloseTo(250, 0);
    const scaled = routeSurface({
      ...route,
      legs: [{ coords: [A, B], split: { road: 500, track: 500, path: 0 }, surface: [[0, 'road'], [500, 'track']] }],
    });
    expect(scaled[1][0]).toBeCloseTo(250, 0);
  });
});
