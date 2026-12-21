import { describe, expect, it } from 'vitest';
import { duskWarning, nightNote } from './liveAlerts';
import type { NavPath } from './types';
import { cumulativeM, type LngLat } from '@/lib/geo';

const A: LngLat = [7.18, 47.19];
const line: LngLat[] = [A, [7.3, 47.19]];
const path: NavPath = { coords: line, cum: cumulativeM(line), totalM: cumulativeM(line)[1], surface: [], stops: [] };

describe('alertes de lumière en navigation', () => {
  it('prévient à moins de 45 minutes du coucher si l’arrivée tombe après', () => {
    const sunset = Date.UTC(2025, 5, 21, 19, 29);
    const warn = duskWarning(A, sunset - 30 * 60_000, 3600);
    expect(warn?.minutes).toBeGreaterThanOrEqual(28);
    expect(warn?.minutes).toBeLessThanOrEqual(32);
    expect(warn!.arrivalMs).toBeGreaterThan(warn!.sunsetMs);
  });

  it('se tait quand l’arrivée est largement avant le coucher, ou le coucher trop loin, ou déjà passé', () => {
    const sunset = Date.UTC(2025, 5, 21, 19, 29);
    expect(duskWarning(A, sunset - 30 * 60_000, 5 * 60)).toBeNull();
    expect(duskWarning(A, sunset - 3 * 3_600_000, 7200)).toBeNull();
    expect(duskWarning(A, sunset + 10 * 60_000, 600)).toBeNull();
  });

  it('annonce au départ une arrivée de nuit, avec l’heure du coucher', () => {
    const note = nightNote(path, Date.UTC(2025, 5, 21, 18), 3 * 3600);
    expect(note).toContain('Vous finirez de nuit');
  });

  it('ne dit rien pour un parcours de jour, et signale un parcours entièrement de nuit', () => {
    expect(nightNote(path, Date.UTC(2025, 5, 21, 7), 3600)).toBeNull();
    expect(nightNote(path, Date.UTC(2025, 5, 21, 23), 3600)).toContain('de nuit');
  });
});
