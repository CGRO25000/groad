import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '@/features/analysis/types';
import type { Poi } from '@/features/poi/poi';
import type { Attention } from './attention';
import { nextImportant, type LocatedPoi } from './important';

const event = (label: string): TraceEvent => ({ kind: 'restriction', level: 3, distanceM: 0, lengthM: 10, lngLat: [7, 47], label });
const attention = (distanceM: number, label = 'Accès interdit'): Attention => ({ event: event(label), distanceM });
const poi = (name: string): Poi => ({ id: name, kind: 'fuel', name, lngLat: [7, 47] });
const located = (name: string, alongM: number, offM = 20): LocatedPoi => ({ poi: poi(name), alongM, offM });

describe('point important à venir', () => {
  it('ne signale rien quand rien ne vient', () => {
    expect(nextImportant([], [], 500)).toBeNull();
    expect(nextImportant([attention(9000)], [located('Station', 9000)], 500)).toBeNull();
  });

  it('retient le passage à surveiller dans les 3 km', () => {
    expect(nextImportant([attention(2000)], [], 500)).toMatchObject({ kind: 'attention', label: 'Accès interdit', distanceM: 1500 });
  });

  it('retient un point d’intérêt posé près du tracé, pas un point éloigné ni dépassé', () => {
    expect(nextImportant([], [located('Station', 900)], 500)).toMatchObject({ kind: 'poi', label: 'Station', distanceM: 400 });
    expect(nextImportant([], [located('Loin du tracé', 900, 800)], 500)).toBeNull();
    expect(nextImportant([], [located('Derrière', 100)], 500)).toBeNull();
  });

  it('prend le plus proche, le passage à surveiller l’emportant à égalité', () => {
    expect(nextImportant([attention(3000)], [located('Station', 1000)], 500)).toMatchObject({ kind: 'poi' });
    expect(nextImportant([attention(1000)], [located('Station', 1000)], 500)).toMatchObject({ kind: 'attention' });
  });
});
