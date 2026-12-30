import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import type { LivePosition } from './liveCore';
import { ARRIVED_M, etaSeconds, smoothSpeed, TripTracker } from './tripProgress';

// Environ 1,5 km vers l'est.
const ROUTE: LngLat[] = [[7, 47], [7.01, 47], [7.02, 47]];
const at = (lng: number, patch: Partial<LivePosition> = {}): LivePosition => ({ lng, lat: 47, accuracy: 5, speed: 10, heading: 90, at: Math.round(lng * 1e6), ...patch });

describe('vitesse lissée', () => {
  it('ignore les arrêts et lisse les écarts', () => {
    expect(smoothSpeed(null, 10)).toBe(10);
    expect(smoothSpeed(10, 0.2)).toBe(10);
    expect(smoothSpeed(10, null)).toBe(10);
    expect(smoothSpeed(null, 0)).toBeNull();
    expect(smoothSpeed(10, 20)).toBeCloseTo(12);
  });

  it('ne donne pas d’heure tant que la vitesse est inconnue', () => {
    expect(etaSeconds(1000, null)).toBeNull();
    expect(etaSeconds(1000, 0.5)).toBeNull();
    expect(etaSeconds(1000, 10)).toBe(100);
  });
});

describe('avancement sur le tracé', () => {
  it('donne le parcouru, le restant et l’heure d’arrivée', () => {
    const tracker = new TripTracker();
    tracker.update(ROUTE, at(7.01));
    const progress = tracker.progress!;
    expect(progress.totalM).toBeGreaterThan(1500);
    expect(progress.doneM).toBeCloseTo(progress.totalM / 2, -1);
    expect(progress.doneM + progress.remainingM).toBeCloseTo(progress.totalM, 5);
    expect(tracker.arrived).toBe(false);
    expect(tracker.etaS()).toBeCloseTo(progress.remainingM / 10, 3);
  });

  it('reste sans estimation à l’arrêt au départ, puis estime dès que ça roule', () => {
    const tracker = new TripTracker();
    tracker.update(ROUTE, at(7, { speed: 0 }));
    expect(tracker.progress!.doneM).toBe(0);
    expect(tracker.etaS()).toBeNull();
    tracker.update(ROUTE, at(7.002, { speed: 8 }));
    expect(tracker.etaS()).not.toBeNull();
  });

  it('constate l’arrivée près de la fin du tracé, et la garde', () => {
    const tracker = new TripTracker();
    tracker.update(ROUTE, at(7.01));
    tracker.update(ROUTE, at(7.0178));
    expect(tracker.progress!.remainingM).toBeGreaterThan(ARRIVED_M);
    expect(tracker.arrived).toBe(false);
    tracker.update(ROUTE, at(7.019));
    expect(tracker.progress!.remainingM).toBeLessThanOrEqual(ARRIVED_M);
    expect(tracker.arrived).toBe(true);
    // Le tracé et la position disparaissent à la fin du partage : l'arrivée constatée reste.
    tracker.update(null, null);
    expect(tracker.arrived).toBe(true);
    expect(tracker.etaS()).toBeNull();
  });

  it('ne prend pas le départ d’une boucle pour une arrivée', () => {
    const loop: LngLat[] = [[7, 47], [7.01, 47], [7.01, 47.01], [7, 47.01], [7, 47]];
    const tracker = new TripTracker();
    tracker.update(loop, at(7, { lat: 47, speed: 5 }));
    expect(tracker.arrived).toBe(false);
    tracker.update(loop, { ...at(7.01), lat: 47.005, at: 2 });
    tracker.update(loop, { ...at(7), lat: 47.009, at: 3 });
    tracker.update(loop, { ...at(7), lat: 47.0001, at: 4 });
    expect(tracker.arrived).toBe(true);
  });

  it('ne conclut rien quand la personne est loin du parcours', () => {
    const tracker = new TripTracker();
    tracker.update(ROUTE, { ...at(7.02), lat: 47.05 });
    expect(tracker.progress!.offRouteM).toBeGreaterThan(1000);
    expect(tracker.arrived).toBe(false);
  });

  it('n’a rien à dire sans tracé partagé', () => {
    const tracker = new TripTracker();
    tracker.update(null, at(7.01));
    expect(tracker.progress).toBeNull();
    expect(tracker.etaS()).toBeNull();
    expect(tracker.arrived).toBe(false);
  });

  it('ignore une position déjà vue', () => {
    const tracker = new TripTracker();
    tracker.update(ROUTE, at(7.01));
    const first = tracker.progress;
    tracker.update(ROUTE, at(7.01));
    expect(tracker.progress).toBe(first);
  });
});
