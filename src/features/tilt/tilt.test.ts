import { describe, expect, it } from 'vitest';
import { attitudeOf, gradePercent, headingOf, levelOf, normalizeScreenAngle, PITCH_LIMITS, ROLL_LIMITS, smoothVector, toScreen, upVector, type Sample } from './tilt';

const sample = (alpha: number, beta: number, gamma: number, extra: Partial<Sample> = {}): Sample => ({ alpha, beta, gamma, absolute: true, compassHeading: null, ...extra });

describe('verticale vue par le téléphone', () => {
  it('est toujours un vecteur unité', () => {
    for (const [b, g] of [[0, 0], [90, 0], [45, 30], [-20, 70], [120, -10]]) expect(Math.hypot(...upVector(b, g))).toBeCloseTo(1, 10);
  });
});

describe('tangage et dévers, téléphone debout face au conducteur', () => {
  const attitude = (beta: number, gamma: number, angle = 0) => attitudeOf(toScreen(upVector(beta, gamma), angle), 'upright');

  it('à plat sur sol horizontal : zéro', () => {
    const a = attitude(90, 0);
    expect(a.pitchDeg).toBeCloseTo(0, 6);
    expect(a.rollDeg).toBeCloseTo(0, 6);
  });
  it("l'avant qui monte donne un tangage positif, l'avant qui descend un tangage négatif", () => {
    expect(attitude(100, 0).pitchDeg).toBeCloseTo(10, 6);
    expect(attitude(80, 0).pitchDeg).toBeCloseTo(-10, 6);
  });
  it('le côté droit qui descend donne un dévers positif', () => {
    const roll = 15;
    const up: [number, number, number] = [-Math.sin((roll * Math.PI) / 180), Math.cos((roll * Math.PI) / 180), 0];
    expect(attitudeOf(up, 'upright').rollDeg).toBeCloseTo(15, 6);
    expect(attitudeOf([-up[0], up[1], 0], 'upright').rollDeg).toBeCloseTo(-15, 6);
  });
  it('donne le même résultat téléphone en paysage', () => {
    const a = attitude(0, -90, 90);
    expect(a.pitchDeg).toBeCloseTo(0, 6);
    expect(a.rollDeg).toBeCloseTo(0, 6);
  });
});

describe('tangage et dévers, téléphone à plat', () => {
  const attitude = (beta: number, gamma: number) => attitudeOf(upVector(beta, gamma), 'flat');

  it('mesure la pente dans le sens du haut de l’écran et le dévers sur le côté', () => {
    expect(attitude(0, 0).pitchDeg).toBeCloseTo(0, 6);
    expect(attitude(10, 0).pitchDeg).toBeCloseTo(10, 6);
    expect(attitude(0, 12).rollDeg).toBeCloseTo(12, 6);
    expect(attitude(0, -12).rollDeg).toBeCloseTo(-12, 6);
  });
});

describe('boussole', () => {
  it('donne le cap vers lequel regarde le conducteur, téléphone debout', () => {
    expect(headingOf(sample(0, 90, 0), 'upright', 0)).toBeCloseTo(0, 6);
    expect(headingOf(sample(90, 90, 0), 'upright', 0)).toBeCloseTo(270, 6);
    expect(headingOf(sample(180, 90, 0), 'upright', 0)).toBeCloseTo(180, 6);
  });
  it('donne 360 - alpha, téléphone à plat', () => {
    expect(headingOf(sample(0, 0, 0), 'flat', 0)).toBeCloseTo(0, 6);
    expect(headingOf(sample(90, 0, 0), 'flat', 0)).toBeCloseTo(270, 6);
    expect(headingOf(sample(30, 0, 0), 'flat', 0)).toBeCloseTo(330, 6);
  });
  it('suit la rotation de l’écran', () => {
    expect(headingOf(sample(0, 0, 0), 'flat', 90)).toBeCloseTo(90, 6);
  });
  it('préfère le cap fourni par le système et refuse un alpha non absolu', () => {
    expect(headingOf(sample(10, 0, 0, { compassHeading: 123 }), 'flat', 0)).toBe(123);
    expect(headingOf(sample(10, 0, 0, { absolute: false }), 'flat', 0)).toBeNull();
  });
});

describe('lissage et seuils', () => {
  it('lisse sans changer la norme', () => {
    const v = smoothVector([0, 1, 0], [0.5, 0.8, 0.3].map((n) => n / Math.hypot(0.5, 0.8, 0.3)) as [number, number, number]);
    expect(Math.hypot(...v)).toBeCloseTo(1, 10);
    expect(smoothVector(null, [0, 0, 1])).toEqual([0, 0, 1]);
  });
  it('classe la prudence selon l’angle', () => {
    expect(levelOf(10, ROLL_LIMITS)).toBe('ok');
    expect(levelOf(-22, ROLL_LIMITS)).toBe('warn');
    expect(levelOf(31, ROLL_LIMITS)).toBe('danger');
    expect(levelOf(26, PITCH_LIMITS)).toBe('warn');
    expect(gradePercent(45)).toBeCloseTo(100, 6);
    expect(normalizeScreenAngle(-90)).toBe(270);
    expect(normalizeScreenAngle(88)).toBe(90);
  });
});
