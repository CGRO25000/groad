import { describe, expect, it } from 'vitest';
import { browserIsOutdated } from './browserSupport';

const css = (...supported: string[]) => ({ supports: (property: string, value: string) => supported.includes(`${property}:${value}`) });

describe('navigateur trop ancien', () => {
  const modern = css('color:color-mix(in srgb, red, blue)', 'height:100dvh');

  it('accepte un navigateur récent', () => {
    expect(browserIsOutdated(modern)).toBe(false);
  });

  it('refuse un navigateur sans mélange de couleurs ou sans unités dvh', () => {
    expect(browserIsOutdated(css('height:100dvh'))).toBe(true);
    expect(browserIsOutdated(css('color:color-mix(in srgb, red, blue)'))).toBe(true);
  });

  it('refuse l’absence de CSS.supports', () => {
    expect(browserIsOutdated(undefined)).toBe(true);
  });
});
