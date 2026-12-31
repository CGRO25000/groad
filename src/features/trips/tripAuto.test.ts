import { describe, expect, it } from 'vitest';
import { sanitizeTrip, shareableTrip } from './sanitize';
import { addWaypoint, insertWaypoint, moveWaypoint, placeName, removeWaypoint, setOvernight, withAutoStages, withStage } from './tripEdit';
import { LIMITS, noRepeatOf, type Trip, type TripWaypoint } from './types';

const base = (extra: Partial<Trip> = {}): Trip => ({ id: 't', name: 'Voyage', stageIds: [], maxHoursPerDay: 6, createdAt: 1, updatedAt: 2, ...extra });
const wp = (id: string, name = id, lng = 7): TripWaypoint => ({ id, name, lngLat: [lng, 47] });

describe('lieux du voyage', () => {
  it('ajoute les lieux dans l’ordre avec un nom court', () => {
    const t = addWaypoint(addWaypoint(base(), wp('a', 'Bienne, Berne, Suisse')), wp('b', 'Zermatt'));
    expect(t.waypoints?.map((w) => w.name)).toEqual(['Bienne', 'Zermatt']);
    expect(addWaypoint(t, wp('a'))).toBe(t);
    expect(placeName('  ')).toBe('Lieu');
  });

  it('limite le nombre de lieux', () => {
    const full = base({ waypoints: Array.from({ length: LIMITS.waypoints }, (_, i) => wp(`w${i}`)) });
    expect(addWaypoint(full, wp('extra'))).toBe(full);
    expect(insertWaypoint(full, wp('extra'), 1)).toBe(full);
  });

  it('insère un lieu entre le départ et l’arrivée, jamais avant ni après', () => {
    const t = base({ waypoints: [wp('a'), wp('b'), wp('c')] });
    expect(insertWaypoint(t, wp('x'), 1).waypoints?.map((w) => w.id)).toEqual(['a', 'x', 'b', 'c']);
    expect(insertWaypoint(t, wp('x'), 0).waypoints?.map((w) => w.id)).toEqual(['a', 'x', 'b', 'c']);
    expect(insertWaypoint(t, wp('x'), 9).waypoints?.map((w) => w.id)).toEqual(['a', 'b', 'x', 'c']);
    expect(insertWaypoint(base({ waypoints: [wp('a')] }), wp('x'), 0).waypoints?.map((w) => w.id)).toEqual(['a', 'x']);
    expect(insertWaypoint(t, wp('b'), 1)).toBe(t);
  });

  it('garde la catégorie d’un point d’intérêt et l’option « sans repasser » dans les sauvegardes', () => {
    const trip = sanitizeTrip({
      ...base({ stageIds: ['d1'] }),
      noRepeat: false,
      autoRouteIds: ['d1'],
      autoSig: '["sig"]',
      waypoints: [{ id: 'a', name: 'A', lngLat: [7, 47] }, { id: 'p', name: 'Belvédère', lngLat: [7.1, 47], poi: 'view' }, { id: 'q', name: 'Q', lngLat: [7.2, 47], poi: 'nimporte' }],
    })!;
    expect(trip.noRepeat).toBe(false);
    expect(trip.autoSig).toBe('["sig"]');
    expect(trip.waypoints?.map((w) => w.poi)).toEqual([undefined, 'view', undefined]);
    expect(noRepeatOf(trip)).toBe(false);
    expect(noRepeatOf(base())).toBe(true);
    // Le partage d'un voyage n'emporte pas l'empreinte du calcul.
    expect(shareableTrip(trip).autoSig).toBeUndefined();
  });

  it('déplace et retire des lieux', () => {
    const t = base({ waypoints: [wp('a'), wp('b'), wp('c')] });
    expect(moveWaypoint(t, 0, 1).waypoints?.map((w) => w.id)).toEqual(['b', 'a', 'c']);
    expect(moveWaypoint(t, 0, -1)).toBe(t);
    expect(removeWaypoint(t, 'b').waypoints?.map((w) => w.id)).toEqual(['a', 'c']);
    expect(removeWaypoint(base({ waypoints: [wp('a')] }), 'a').waypoints).toBeUndefined();
  });

  it('impose une nuit à un lieu intermédiaire seulement', () => {
    const t = base({ waypoints: [wp('a'), wp('b'), wp('c')] });
    expect(setOvernight(t, 'b', true).waypoints?.[1].overnight).toBe(true);
    expect(setOvernight(setOvernight(t, 'b', true), 'b', false).waypoints?.[1]).toEqual(wp('b'));
    expect(setOvernight(t, 'a', true)).toBe(t);
    expect(setOvernight(t, 'c', true)).toBe(t);
  });
});

describe('étapes créées par le calcul automatique', () => {
  const days = [
    { suggestedStart: '07:30', stay: { name: 'Hôtel du Lac' } },
    { suggestedStart: null, stay: null },
  ];

  it('fait des parcours du calcul les étapes du voyage', () => {
    const t = withAutoStages(base({ stageIds: ['old'], stageInfo: { old: { note: 'ancienne' } } }), ['d1', 'd2'], days);
    expect(t.stageIds).toEqual(['d1', 'd2']);
    expect(t.autoRouteIds).toEqual(['d1', 'd2']);
    expect(t.stageInfo?.old).toBeUndefined();
    expect(t.stageInfo?.d1).toEqual({ startTime: '07:30', autoStart: true, lodging: { name: 'Hôtel du Lac', auto: true } });
    expect(t.stageInfo?.d2).toBeUndefined();
  });

  it('garde ce qui a été saisi à la main et remplace les propositions précédentes', () => {
    const first = withAutoStages(base(), ['d1', 'd2'], days);
    const edited = withStage(withStage(first, 'd1', { note: 'Col fermé' }), 'd2', { startTime: '10:00', lodging: { name: 'Chez Marie', phone: '123' } });
    const again = withAutoStages(edited, ['d1', 'd2'], [
      { suggestedStart: '07:45', stay: { name: 'Gîte du Col' } },
      { suggestedStart: '06:00', stay: { name: 'Camping' } },
    ]);
    expect(again.stageInfo?.d1).toEqual({ note: 'Col fermé', startTime: '07:45', autoStart: true, lodging: { name: 'Gîte du Col', auto: true } });
    expect(again.stageInfo?.d2).toEqual({ startTime: '10:00', lodging: { name: 'Chez Marie', phone: '123' } });
  });

  it('retire une proposition devenue inutile', () => {
    const first = withAutoStages(base(), ['d1'], [{ suggestedStart: '07:30', stay: { name: 'Hôtel' } }]);
    const again = withAutoStages(first, ['d1'], [{ suggestedStart: null, stay: null }]);
    expect(again.stageInfo).toBeUndefined();
  });

  it('rouvre un voyage terminé', () => {
    const t = withAutoStages(base({ startedAt: 1, finishedAt: 5 }), ['d1'], [{ suggestedStart: null, stay: null }]);
    expect(t.finishedAt).toBeUndefined();
    expect(t.startedAt).toBe(1);
  });
});

describe('lieux et réglages relus depuis un fichier', () => {
  it('contrôle les lieux', () => {
    const t = sanitizeTrip({
      id: 't1',
      name: 'Alpes',
      stageIds: ['a', 'b'],
      maxHoursPerDay: 6,
      waypoints: [
        { id: 'w1', name: 'Bienne', lngLat: [7.2, 47.1] },
        { id: 'w1', name: 'x'.repeat(300), lngLat: [7.5, 46.9], overnight: true },
        { id: 'w3', name: 'Hors du monde', lngLat: [400, 12] },
        { id: 'w4', lngLat: 'non' },
        'texte',
      ],
      activity: 'moto',
      terrain: 140,
      autoRouteIds: ['a', 'zzz', 'b c'],
    })!;
    expect(t.waypoints).toHaveLength(2);
    expect(t.waypoints?.[0]).toEqual({ id: 'w1', name: 'Bienne', lngLat: [7.2, 47.1] });
    expect(t.waypoints?.[1].id).toBe('w1x');
    expect(t.waypoints?.[1].name).toHaveLength(80);
    expect(t.waypoints?.[1].overnight).toBe(true);
    expect(t.activity).toBe('moto');
    expect(t.terrain).toBeUndefined();
    expect(t.autoRouteIds).toEqual(['a']);
  });

  it('garde les péages et autoroutes évités par un voyage, avec les valeurs explicites', () => {
    expect(sanitizeTrip({ id: 't', name: 'x', stageIds: [], avoid: { tolls: true, motorways: 'oui', extra: 1 } })?.avoid).toEqual({ tolls: true, motorways: false });
    expect(sanitizeTrip({ id: 't', name: 'x', stageIds: [], avoid: { tolls: false } })?.avoid).toEqual({ tolls: false, motorways: false });
    expect(sanitizeTrip({ id: 't', name: 'x', stageIds: [], avoid: 'oui' })?.avoid).toBeUndefined();
    expect(sanitizeTrip({ id: 't', name: 'x', stageIds: [] })?.avoid).toBeUndefined();
  });

  it('ignore un type de véhicule inconnu', () => {
    expect(sanitizeTrip({ id: 't', name: 'x', stageIds: [], activity: 'jetski' })?.activity).toBeUndefined();
  });

  it('un voyage partagé garde ses lieux mais pas la liste des parcours automatiques', () => {
    const shared = shareableTrip(base({ stageIds: ['a'], waypoints: [wp('a'), wp('b')], autoRouteIds: ['a'], activity: 'vtt', terrain: 50 }));
    expect(shared.waypoints).toHaveLength(2);
    expect(shared.autoRouteIds).toBeUndefined();
    expect(shared.activity).toBe('vtt');
  });

  it('conserve les propositions automatiques dans une sauvegarde', () => {
    const t = sanitizeTrip({ id: 't', name: 'x', stageIds: ['a'], stageInfo: { a: { startTime: '07:30', autoStart: true, lodging: { name: 'Hôtel', auto: true } } } })!;
    expect(t.stageInfo?.a).toEqual({ startTime: '07:30', autoStart: true, lodging: { name: 'Hôtel', auto: true } });
    const loose = sanitizeTrip({ id: 't', name: 'x', stageIds: ['a'], stageInfo: { a: { autoStart: true, lodging: { name: '', auto: true } } } })!;
    expect(loose.stageInfo).toBeUndefined();
  });
});
