import { describe, expect, it } from 'vitest';
import type { Route } from '@/features/routes/types';
import { membershipOf, tripGroups, tripsLabel } from './membership';
import type { Trip } from './types';

const trip = (id: string, name: string, stageIds: string[], extra: Partial<Trip> = {}): Trip => ({ id, name, stageIds, maxHoursPerDay: 6, createdAt: 1, updatedAt: 1, ...extra });
const route = (id: string): Route => ({ id, name: id }) as Route;

describe('parcours et traces des voyages', () => {
  const trips = [
    trip('t1', 'Tour du Jura', ['a', 'b', 'c'], { autoRouteIds: ['b', 'c'], stageInfo: { a: { trackIds: ['k1'] }, b: { trackIds: ['k1', 'k2'] } } }),
    trip('t2', 'Alpes', ['a']),
  ];
  const membership = membershipOf(trips);

  it('retrouve les voyages qui utilisent un parcours, avec le numéro d’étape', () => {
    expect(membership.routes.get('a')).toEqual([
      { id: 't1', name: 'Tour du Jura', day: 1 },
      { id: 't2', name: 'Alpes', day: 1 },
    ]);
    expect(membership.routes.get('c')).toEqual([{ id: 't1', name: 'Tour du Jura', day: 3 }]);
    expect(membership.routes.get('zzz')).toBeUndefined();
  });

  it('retrouve les traces associées à une étape', () => {
    expect(membership.tracks.get('k1')?.map((r) => r.day)).toEqual([1, 2]);
    expect(membership.tracks.get('k2')).toEqual([{ id: 't1', name: 'Tour du Jura', day: 2 }]);
  });

  it('distingue les parcours créés par le calcul automatique', () => {
    expect([...membership.generated].sort()).toEqual(['b', 'c']);
    expect(membership.generated.has('a')).toBe(false);
  });

  it('écrit où un parcours sert', () => {
    expect(tripsLabel(undefined)).toBeNull();
    expect(tripsLabel([])).toBeNull();
    expect(tripsLabel(membership.routes.get('c'))).toBe('Tour du Jura · jour 3');
    expect(tripsLabel(membership.routes.get('a'))).toBe('Tour du Jura, Alpes');
  });
});

describe('groupes par voyage', () => {
  it('range les étapes dans l’ordre du voyage et ignore les parcours supprimés', () => {
    const groups = tripGroups([trip('t1', 'Jura', ['c', 'gone', 'a'])], [route('a'), route('c')]);
    expect(groups).toHaveLength(1);
    expect(groups[0].stages.map((s) => [s.route.id, s.day])).toEqual([
      ['c', 1],
      ['a', 3],
    ]);
  });

  it('écarte les voyages sans étape et met le voyage en cours en premier', () => {
    const groups = tripGroups([trip('vide', 'Vide', []), trip('prevu', 'Prévu', ['a']), trip('en-cours', 'En cours', ['b'], { startedAt: 5 })], [route('a'), route('b')]);
    expect(groups.map((g) => g.trip.id)).toEqual(['en-cours', 'prevu']);
  });
});
