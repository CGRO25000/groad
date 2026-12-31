import { describe, expect, it } from 'vitest';
import { addChecklistItem, addStage, copyOf, moveStage, moveUserWaypoint, patchChecklist, patchWaypoint, planWaypoints, removeStage, resetProgress, setOvernight, sortTrips, suggestionsFor, withProgress, withStage } from './tripEdit';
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

describe('sous-étapes d’un voyage', () => {
  const w = (id: string, extra: object = {}) => ({ id, name: id, lngLat: [7, 47] as [number, number], ...extra });
  const trip = () =>
    base({
      waypoints: [w('a'), w('p', { poi: 'view' }), w('s1', { auto: 'stop', poi: 'food', pauseMin: 45 }), w('n1', { auto: 'stay', poi: 'lodging', endsDay: true }), w('b')],
    });

  it('modifier une pause ou une nuit proposée la garde aux prochains calculs', () => {
    const next = patchWaypoint(trip(), 's1', { name: 'chez Marcel', note: 'Fermé le lundi', pauseMin: 30 });
    const edited = next.waypoints!.find((x) => x.id === 's1')!;
    expect(edited).toMatchObject({ name: 'chez Marcel', note: 'Fermé le lundi', pauseMin: 30, auto: 'stop', kept: true });
    expect(next.waypoints!.find((x) => x.id === 'p')).not.toHaveProperty('kept');
  });

  it('un champ à undefined est retiré, le nom est abrégé comme à la saisie', () => {
    const next = patchWaypoint(trip(), 'p', { poi: undefined, name: 'Col du Jura, Suisse' });
    const edited = next.waypoints!.find((x) => x.id === 'p')!;
    expect(edited.poi).toBeUndefined();
    expect(edited).not.toHaveProperty('poi');
    expect(edited.name).toBe('Col du Jura');
    expect(patchWaypoint(trip(), 'inconnu', { name: 'x' })).toEqual(trip());
  });

  it('un calcul complet repart des lieux saisis et des propositions modifiées', () => {
    const kept = patchWaypoint(trip(), 'n1', { name: 'Hôtel du Lac' });
    const inputs = planWaypoints(kept);
    // La pause jamais modifiée disparaît ; la nuit modifiée devient une nuit imposée.
    expect(inputs.map((x) => x.id)).toEqual(['a', 'p', 'n1', 'b']);
    expect(inputs[2]).toMatchObject({ overnight: true, kept: true });
    expect(inputs[2]).not.toHaveProperty('endsDay');
    expect(planWaypoints(trip()).map((x) => x.id)).toEqual(['a', 'p', 'b']);
  });

  it('une nuit demandée sur une pause proposée la garde aussi', () => {
    const next = setOvernight(trip(), 's1', true);
    expect(next.waypoints!.find((x) => x.id === 's1')).toMatchObject({ overnight: true, kept: true });
  });

  it('monter ou descendre un lieu saisi saute les pauses proposées', () => {
    const t = trip();
    expect(moveUserWaypoint(t, 1, 1).waypoints!.map((x) => x.id)).toEqual(['a', 'b', 's1', 'n1', 'p']);
    expect(moveUserWaypoint(t, 1, -1).waypoints!.map((x) => x.id)).toEqual(['p', 'a', 's1', 'n1', 'b']);
    expect(moveUserWaypoint(t, 2, 1)).toBe(t);
    expect(moveUserWaypoint(t, 4, 1)).toBe(t);
  });

  it('les nouveaux champs d’une sous-étape sont contrôlés à la lecture', () => {
    const clean = sanitizeTrip({
      id: 't',
      name: 'x',
      stageIds: [],
      waypoints: [
        { id: 'a', name: 'A', lngLat: [7, 47] },
        { id: 'b', name: 'B', lngLat: [7.1, 47], poi: 'food', note: ' Ouvert ', pauseMin: 40, auto: 'stop', kept: true, endsDay: true },
        { id: 'c', name: 'C', lngLat: [7.2, 47], pauseMin: 9999, auto: 'inconnu', kept: true },
      ],
    });
    expect(clean?.waypoints?.[1]).toEqual({ id: 'b', name: 'B', lngLat: [7.1, 47], poi: 'food', note: 'Ouvert', pauseMin: 40, auto: 'stop', kept: true, endsDay: true });
    expect(clean?.waypoints?.[2]).toEqual({ id: 'c', name: 'C', lngLat: [7.2, 47] });
  });
});