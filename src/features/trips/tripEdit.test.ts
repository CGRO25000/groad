import { describe, expect, it } from 'vitest';
import { addChecklistItem, addStage, copyOf, moveStage, patchChecklist, removeStage, resetProgress, sortTrips, suggestionsFor, withProgress, withStage } from './tripEdit';
import { sanitizeTrip, shareableTrip, validDay } from './sanitize';
import { statusOf, type Trip } from './types';

const base = (extra: Partial<Trip> = {}): Trip => ({ id: 't', name: 'Voyage', stageIds: ['a', 'b', 'c'], maxHoursPerDay: 6, createdAt: 1, updatedAt: 2, ...extra });

describe('modification d’un voyage', () => {
  it('ajoute, retire et déplace les étapes sans doublon', () => {
    expect(addStage(base(), 'd').stageIds).toEqual(['a', 'b', 'c', 'd']);
    expect(addStage(base(), 'a').stageIds).toEqual(['a', 'b', 'c']);
    expect(moveStage(base(), 0, 1).stageIds).toEqual(['b', 'a', 'c']);
    expect(moveStage(base(), 0, -1).stageIds).toEqual(['a', 'b', 'c']);
    expect(moveStage(base(), 2, 1).stageIds).toEqual(['a', 'b', 'c']);
  });

  it('retirer une étape retire aussi sa fiche', () => {
    const t = withStage(base(), 'b', { note: 'Col fermé en hiver' });
    expect(t.stageInfo?.b?.note).toBe('Col fermé en hiver');
    const next = removeStage(t, 'b');
    expect(next.stageIds).toEqual(['a', 'c']);
    expect(next.stageInfo).toBeUndefined();
  });

  it('une fiche d’étape vidée disparaît', () => {
    const t = withStage(withStage(base(), 'a', { note: 'x', restAfter: 2 }), 'a', { note: '', restAfter: 0 });
    expect(t.stageInfo).toBeUndefined();
    expect(withStage(base(), 'a', { done: false }).stageInfo).toBeUndefined();
  });

  it('un voyage est terminé quand toutes les étapes existantes sont faites, et se rouvre ensuite', () => {
    const exists = new Set(['a', 'b']);
    const half = withProgress(withStage(base({ stageIds: ['a', 'b', 'gone'] }), 'a', { done: true }), exists, 500);
    expect(half.finishedAt).toBeUndefined();
    const done = withProgress(withStage(half, 'b', { done: true }), exists, 500);
    expect(done.finishedAt).toBe(500);
    expect(done.startedAt).toBe(500);
    expect(statusOf(done)).toBe('done');
    const reopened = withProgress(withStage(done, 'b', { done: false }), exists, 900);
    expect(reopened.finishedAt).toBeUndefined();
    expect(statusOf(reopened)).toBe('running');
  });

  it('remet un voyage à zéro en gardant les traces associées', () => {
    const progressed = withStage(base({ startedAt: 5, finishedAt: 9 }), 'a', { done: true, doneAt: 3, trackIds: ['t1'], note: 'N' });
    const reset = resetProgress(progressed);
    expect(reset.startedAt).toBeUndefined();
    expect(reset.finishedAt).toBeUndefined();
    expect(reset.stageInfo?.a).toEqual({ trackIds: ['t1'], note: 'N' });
    expect(statusOf(reset)).toBe('planned');
    expect(resetProgress(base()).stageInfo).toBeUndefined();
  });

  it('classe les voyages : en cours, prochains départs, brouillons, terminés', () => {
    const list = [
      base({ id: 'done', finishedAt: 9, startedAt: 1 }),
      base({ id: 'draft', stageIds: [], updatedAt: 50 }),
      base({ id: 'later', startDate: '2026-09-01' }),
      base({ id: 'sooner', startDate: '2026-07-01' }),
      base({ id: 'undated', updatedAt: 70 }),
      base({ id: 'running', startedAt: 3 }),
    ];
    expect(sortTrips(list).map((t) => t.id)).toEqual(['running', 'sooner', 'later', 'undated', 'draft', 'done']);
  });

  it('gère la liste de préparatifs', () => {
    let t = addChecklistItem(base(), '  Gants  ', 'i1');
    t = addChecklistItem(t, 'gants', 'i2');
    t = addChecklistItem(t, '', 'i3');
    expect(t.checklist).toEqual([{ id: 'i1', text: 'Gants', done: false }]);
    t = patchChecklist(t, 'i1', { done: true });
    expect(t.checklist?.[0].done).toBe(true);
    expect(patchChecklist(t, 'i1', null).checklist).toBeUndefined();
  });

  it('propose des préparatifs adaptés, sans ceux déjà notés', () => {
    const t = addChecklistItem(base(), 'Lampe frontale', 'i1');
    const fuel = suggestionsFor(t, ['fuel']);
    expect(fuel).toContain('Bidon de carburant de secours');
    expect(fuel).not.toContain('Lampe frontale');
    expect(suggestionsFor(base(), ['bike'])).toContain('Chambre à air et pompe');
    expect(suggestionsFor(base(), [])).not.toContain('Bidon de carburant de secours');
  });

  it('une copie repart de zéro', () => {
    const original = withStage(base({ vehicleId: 'v1', startedAt: 5, finishedAt: 9, checklist: [{ id: 'c', text: 'Gants', done: true }] }), 'a', { note: 'N', done: true, doneAt: 3, trackIds: ['t1'], lodgingCost: 50 });
    const copy = copyOf(original, 'new', 77);
    expect(copy).toMatchObject({ id: 'new', name: 'Voyage (copie)', createdAt: 77, vehicleId: 'v1', stageIds: ['a', 'b', 'c'] });
    expect(copy.startedAt).toBeUndefined();
    expect(copy.finishedAt).toBeUndefined();
    expect(copy.stageInfo?.a).toEqual({ note: 'N', lodgingCost: 50 });
    expect(copy.checklist?.[0].done).toBe(false);
  });
});

describe('lecture d’un voyage reçu ou sauvegardé', () => {
  it('relit un voyage ancien tel quel', () => {
    expect(sanitizeTrip({ id: 't1', name: 'Alpes', stageIds: ['a', 'b'], maxHoursPerDay: 4, startDate: '2026-07-01', createdAt: 3, updatedAt: 4 })).toEqual({
      id: 't1',
      name: 'Alpes',
      stageIds: ['a', 'b'],
      maxHoursPerDay: 4,
      startDate: '2026-07-01',
      createdAt: 3,
      updatedAt: 4,
    });
  });

  it('contrôle chaque champ', () => {
    const t = sanitizeTrip({
      id: 't1',
      name: ' ',
      stageIds: ['a', 'a', 'b c', '__proto__', 'd'],
      maxHoursPerDay: 99,
      startDate: '2026-02-31',
      startTime: '25:00',
      riders: 0,
      breakMin: 45.4,
      fuelPrice: -1,
      currency: 'XXX',
      description: 'x'.repeat(5000),
      stageInfo: {
        a: { note: 'ok', startTime: '07:15', restAfter: 99, lodgingCost: -4, otherCost: 12.346, lodging: { name: 'Hôtel', phone: '123' }, trackIds: ['t', 'bad id'], done: true, doneAt: 9 },
        __proto__: { note: 'pirate' },
        zzz: { note: 'inconnue' },
      },
      checklist: [{ id: 'x', text: 'Gants', done: true }, { id: 'x', text: 'Casque' }, { text: '' }, 'nope'],
    })!;
    expect(t.name).toBe('Voyage');
    expect(t.stageIds).toEqual(['a', 'd']);
    expect(t.maxHoursPerDay).toBe(6);
    expect(t.startDate).toBeUndefined();
    expect(t.startTime).toBeUndefined();
    expect(t.riders).toBeUndefined();
    expect(t.breakMin).toBe(45);
    expect(t.fuelPrice).toBeUndefined();
    expect(t.currency).toBeUndefined();
    expect(t.description).toHaveLength(1000);
    expect(Object.keys(t.stageInfo ?? {})).toEqual(['a']);
    expect(t.stageInfo?.a).toEqual({ note: 'ok', startTime: '07:15', otherCost: 12.35, lodging: { name: 'Hôtel', phone: '123' }, trackIds: ['t'], done: true, doneAt: 9 });
    expect(t.checklist).toEqual([
      { id: 'x', text: 'Gants', done: true },
      { id: 'xx', text: 'Casque', done: false },
    ]);
    expect(({} as Record<string, unknown>).note).toBeUndefined();
  });

  it('refuse un identifiant invalide', () => {
    expect(sanitizeTrip(null)).toBeNull();
    expect(sanitizeTrip({ id: 'a b', name: 'x' })).toBeNull();
    expect(sanitizeTrip({ id: '__proto__' })).toBeNull();
  });

  it('valide les dates du calendrier', () => {
    expect(validDay('2028-02-29')).toBe(true);
    expect(validDay('2027-02-29')).toBe(false);
    expect(validDay('2026-13-01')).toBe(false);
    expect(validDay(20260101)).toBe(false);
  });

  it('un voyage partagé n’emporte ni progression, ni traces, ni véhicule', () => {
    const shared = shareableTrip(
      withStage(base({ vehicleId: 'v', startedAt: 1, finishedAt: 2, checklist: [{ id: 'c', text: 'Gants', done: true }] }), 'a', { note: 'N', done: true, doneAt: 1, trackIds: ['t'], lodging: { name: 'Gîte' } }),
    );
    expect(shared.vehicleId).toBeUndefined();
    expect(shared.startedAt).toBeUndefined();
    expect(shared.stageInfo).toEqual({ a: { note: 'N', lodging: { name: 'Gîte' } } });
    expect(shared.checklist?.[0].done).toBe(false);
  });
});
