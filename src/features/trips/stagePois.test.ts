import { describe, expect, it } from 'vitest';
import { patchPoi, type Poi } from '@/features/poi/poi';
import type { Route } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { planTrip } from './plan';
import { interestPois, interestText, namesOf, stagePois } from './stagePois';
import { summarizeTrip } from './tripStats';
import { tripIcs, tripSummaryText } from './tripShare';
import type { Trip } from './types';

const KM = 1 / 111.195;
const at = (km: number, offM = 0): LngLat => [7 + offM / 111_195, 47 + km * KM];

// Étape de 100 km vers le nord, 5 h de conduite.
function route(pois: Poi[]): Route {
  const coords = Array.from({ length: 11 }, (_, i) => at(i * 10));
  return {
    id: 'r',
    name: 'Jura',
    activity: 'moto',
    points: [coords[0], coords[10]],
    closed: false,
    legs: [{ coords, split: { road: 100_000, track: 0, path: 0 } }],
    pois,
    stats: { distanceM: 100_000, ascentM: 0, descentM: 0, minEleM: 500, maxEleM: 600, durationS: 5 * 3600 },
    profile: null,
    createdAt: 0,
    updatedAt: 0,
  } as unknown as Route;
}

const poi = (id: string, kind: Poi['kind'], name: string, km: number, extra: Partial<Poi> = {}, offM = 0): Poi => ({ id, kind, name, lngLat: at(km, offM), ...extra });

describe('points d’intérêt d’une journée', () => {
  const r = route([
    poi('b', 'view', 'Belvédère', 80),
    poi('a', 'visit', 'Fromagerie', 20, { note: 'Fermée le lundi' }),
    poi('brk-0-0', 'food', 'Café du Col', 50, { note: 'Déjeuner ≈ 60 min · vers 12:10' }),
    poi('far', 'water', 'Source', 40, {}, 4000),
  ]);

  it('les range dans l’ordre du trajet, avec kilomètre et écart au tracé', () => {
    const list = stagePois(r, '08:00');
    expect(list.map((p) => p.name)).toEqual(['Fromagerie', 'Source', 'Café du Col', 'Belvédère']);
    expect(list[0].alongM).toBeCloseTo(20_000, -3);
    // 4 000 degrés-mètres vers l'est valent environ 2,7 km à cette latitude.
    expect(list[1].offM).toBeGreaterThan(2500);
    expect(list[1].offM).toBeLessThan(3000);
  });

  it('estime l’heure de passage, pauses précédentes comprises', () => {
    const list = stagePois(r, '08:00');
    // 20 % du trajet = 1 h de conduite ; 80 % = 4 h, plus 60 min de déjeuner.
    expect(list[0].at).toBe('09:00');
    expect(list[2].at).toBe('10:30');
    expect(list[3].at).toBe('13:00');
    expect(list[2].minutes).toBe(60);
  });

  it('distingue les repères proposés par l’itinéraire automatique', () => {
    expect(stagePois(r, '08:00').map((p) => p.auto)).toEqual([false, false, true, false]);
    expect(interestPois(r).map((p) => p.name)).toEqual(['Belvédère', 'Fromagerie', 'Source']);
  });

  it('résume les noms et les notes', () => {
    const interest = interestPois(r);
    expect(namesOf(interest, 2)).toBe('Belvédère, Fromagerie, +1');
    expect(namesOf(interest, 5)).toBe('Belvédère, Fromagerie, Source');
    expect(namesOf([])).toBe('');
    expect(interestText(interest)).toBe('Belvédère, Fromagerie (Fermée le lundi), Source');
  });

  it('un parcours sans point n’en liste aucun', () => {
    expect(stagePois(route([]), '08:00')).toEqual([]);
    expect(interestPois({ ...route([]), pois: undefined })).toEqual([]);
  });
});

describe('modification d’un point', () => {
  const list: Poi[] = [poi('a', 'visit', 'Fromagerie', 20, { note: 'Fermée' }), poi('b', 'view', 'Belvédère', 80)];

  it('change la catégorie, le nom et la note', () => {
    const next = patchPoi(list, 'a', { kind: 'food', name: '  Ferme du Col  ', note: ' Ouverte ' });
    expect(next[0]).toMatchObject({ kind: 'food', name: 'Ferme du Col', note: 'Ouverte' });
    expect(next[1]).toBe(list[1]);
  });

  it('efface la note vide, garde le nom quand il est vide et ignore une catégorie inconnue', () => {
    const next = patchPoi(list, 'a', { name: '   ', note: '', kind: 'inconnue' as never });
    expect(next[0].name).toBe('Fromagerie');
    expect(next[0].kind).toBe('visit');
    expect(next[0]).not.toHaveProperty('note');
  });

  it('borne la longueur du nom et de la note', () => {
    const next = patchPoi(list, 'b', { name: 'x'.repeat(200), note: 'y'.repeat(500) });
    expect(next[1].name).toHaveLength(80);
    expect(next[1].note).toHaveLength(300);
  });

  it('ne touche à rien si le point n’existe pas', () => {
    expect(patchPoi(list, 'zzz', { name: 'x' })).toEqual(list);
  });
});

describe('points d’intérêt dans le résumé et l’agenda du voyage', () => {
  const trip: Trip = { id: 't', name: 'Tour', stageIds: ['r'], maxHoursPerDay: 6, startDate: '2026-07-10', createdAt: 0, updatedAt: 0 };
  const r = route([poi('a', 'visit', 'Fromagerie', 20, { note: 'Fermée le lundi' }), poi('brk-0-0', 'food', 'Café', 50, { note: 'Pause ≈ 30 min · vers 10:00' })]);
  const plan = planTrip(trip, [r]);

  it('liste les points posés, pas les pauses proposées', () => {
    const text = tripSummaryText(trip, plan, summarizeTrip(trip, plan));
    expect(text).toContain('Points d’intérêt : Fromagerie (Fermée le lundi)');
    expect(text).not.toContain('Café');
  });

  it('les met dans la description de l’événement du jour', () => {
    const ics = tripIcs(trip, plan)!.content.replace(/\r\n /g, '');
    expect(ics).toContain('Points d’intérêt : Fromagerie (Fermée le lundi)');
  });

  it('n’ajoute rien sans point d’intérêt', () => {
    const empty = planTrip(trip, [route([])]);
    expect(tripSummaryText(trip, empty, summarizeTrip(trip, empty))).not.toContain('Points d’intérêt');
  });
});
