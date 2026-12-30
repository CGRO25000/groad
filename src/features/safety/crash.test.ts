import { describe, expect, it } from 'vitest';
import { GRAVITY, QUIET_MS, CrashDetector } from './crash';

const G = GRAVITY;

// Fait rouler le détecteur : 20 mesures par seconde, vitesse GPS donnée.
function run(detector: CrashDetector, from: number, ms: number, accel: (t: number) => number, speed: number | null): { t: number; hit: boolean } {
  let hit = false;
  let t = from;
  for (; t < from + ms; t += 50) hit = detector.feed(t, accel(t), speed) || hit;
  return { t, hit };
}

describe('CrashDetector', () => {
  it('confirme un choc violent à vitesse de route suivi d\'une immobilité', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 12);
    d.feed(t, 7 * G, 12);
    t += 50;
    const still = run(d, t, 1_500 + QUIET_MS + 500, () => G + 0.3, 0);
    expect(still.hit).toBe(true);
  });

  it('ignore un choc quand le véhicule était à l\'arrêt', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 0);
    d.feed(t, 8 * G, 0);
    t += 50;
    expect(run(d, t, 12_000, () => G, 0).hit).toBe(false);
  });

  it('ignore un cahot de tout-terrain sous le seuil', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 10);
    d.feed(t, 3.5 * G, 10);
    t += 50;
    expect(run(d, t, 12_000, () => G, 0).hit).toBe(false);
  });

  it('ignore un choc si le véhicule repart ensuite', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 10);
    d.feed(t, 7 * G, 10);
    t += 50;
    expect(run(d, t, 15_000, () => G + 0.2, 8).hit).toBe(false);
  });

  it('ignore un choc suivi de secousses continues (pas d\'immobilité)', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 10);
    d.feed(t, 7 * G, 10);
    t += 50;
    expect(run(d, t, 20_000, (x) => G + (Math.floor(x / 100) % 2 === 0 ? 5 : -5), null).hit).toBe(false);
  });

  it('abandonne un choc resté sans immobilité durable au-delà de 25 s', () => {
    const d = new CrashDetector();
    let { t } = run(d, 0, 6000, () => G, 10);
    d.feed(t, 7 * G, 10);
    t += 50;
    // Calme coupé toutes les 4 s : jamais 6 s d'affilée.
    const noisy = run(d, t, 40_000, (x) => (Math.floor(x / 4000) % 2 === 0 ? G : G + 6), null);
    expect(noisy.hit).toBe(false);
  });

  it('la sensibilité prudente demande un choc plus fort', () => {
    const d = new CrashDetector('strict');
    let { t } = run(d, 0, 6000, () => G, 12);
    d.feed(t, 5.5 * G, 12);
    t += 50;
    expect(run(d, t, 12_000, () => G, 0).hit).toBe(false);
  });
});
