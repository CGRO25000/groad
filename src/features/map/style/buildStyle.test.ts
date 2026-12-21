import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { BASE_IDS, DEFAULT_OVERLAYS, OVERLAY_IDS, type OverlayState } from '../catalog';
import { THEMES } from '@/features/settings/theme';
import { buildStyle, type MapState } from './buildStyle';
import { groupOf } from './layers';

const CONTOUR_URL = 'dem-contour://{z}/{x}/{y}?x=1';
const allOn = Object.fromEntries(OVERLAY_IDS.map((id) => [id, true])) as OverlayState;

describe('buildStyle', () => {
  it.each(THEMES.flatMap((theme) => BASE_IDS.map((base) => ({ theme, base }))))(
    'produit un style valide ($theme, $base)',
    ({ theme, base }) => {
      const style = buildStyle({ theme, base, overlays: allOn }, CONTOUR_URL);
      expect(validateStyleMin(style)).toEqual([]);
    },
  );

  it('utilise des identifiants de couche uniques et des sources déclarées', () => {
    const style = buildStyle({ theme: 'dark', base: 'vector', overlays: DEFAULT_OVERLAYS }, CONTOUR_URL);
    const ids = style.layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const layer of style.layers) {
      if ('source' in layer && layer.source) expect(style.sources).toHaveProperty(layer.source);
    }
  });

  it('affiche uniquement le fond sélectionné', () => {
    for (const base of BASE_IDS) {
      const style = buildStyle({ theme: 'light', base, overlays: DEFAULT_OVERLAYS }, CONTOUR_URL);
      const visibleBases = new Set(
        style.layers
          .filter((l) => groupOf(l)?.startsWith('base:') && l.layout?.visibility === 'visible')
          .map((l) => groupOf(l)),
      );
      expect([...visibleBases]).toEqual([`base:${base}`]);
    }
  });

  it('suit l’état des superpositions', () => {
    const state: MapState = { theme: 'dark', base: 'topo', overlays: { ...DEFAULT_OVERLAYS, tracks: false, contours: true } };
    const style = buildStyle(state, CONTOUR_URL);
    const visibility = (group: string) =>
      style.layers.filter((l) => groupOf(l) === group).every((l) => l.layout?.visibility === 'visible');
    expect(visibility('overlay:contours')).toBe(true);
    expect(style.layers.filter((l) => groupOf(l) === 'overlay:tracks').every((l) => l.layout?.visibility === 'none')).toBe(true);
  });

  it('garde la position GPS au-dessus de toutes les autres couches', () => {
    const style = buildStyle({ theme: 'night', base: 'osm', overlays: allOn }, CONTOUR_URL);
    expect(style.layers.at(-1)?.id).toBe('pos-vehicle');
  });

  it('atténue les routes et chemins du fond de carte pendant la navigation, sans toucher au reste', () => {
    const state: MapState = { theme: 'dark', base: 'vector', overlays: allOn };
    const opacity = (dim: boolean, id: string) => {
      const layer = buildStyle({ ...state, dim }, CONTOUR_URL).layers.find((l) => l.id === id);
      return (layer?.paint as Record<string, unknown> | undefined)?.['line-opacity'];
    };
    expect(opacity(false, 'vec-road')).toBe(1);
    expect(opacity(true, 'vec-road')).toBeLessThan(0.5);
    expect(opacity(true, 'tracks-track')).toBeLessThan(0.5);
    // Une opacité déjà définie est réduite, pas écrasée.
    expect(opacity(true, 'tracks-track-casing')).toBeLessThan(opacity(false, 'tracks-track-casing') as number);
    expect(opacity(true, 'route-line')).toBeUndefined();
    expect(opacity(true, 'nav-todo')).toBeUndefined();
  });

  it("la couche d'accès restreint n'apparaît que sur demande et suit le mode choisi", () => {
    const style = (restricted: boolean, restrictedMode: 'motor' | 'bike' | 'foot') =>
      buildStyle({ theme: 'dark', base: 'vector', overlays: { ...DEFAULT_OVERLAYS, restricted }, restrictedMode }, CONTOUR_URL);
    const layers = (s: ReturnType<typeof style>) => s.layers.filter((l) => groupOf(l) === 'overlay:restricted');
    expect(layers(style(false, 'motor')).length).toBe(2);
    expect(layers(style(false, 'motor')).every((l) => l.layout?.visibility === 'none')).toBe(true);
    expect(layers(style(true, 'motor')).every((l) => l.layout?.visibility === 'visible')).toBe(true);
    const filterOf = (mode: 'motor' | 'bike' | 'foot') => JSON.stringify(layers(style(true, mode))[1] && (layers(style(true, mode))[1] as { filter?: unknown }).filter);
    expect(filterOf('motor')).not.toContain('bicycle');
    expect(filterOf('bike')).toContain('bicycle');
    expect(filterOf('foot')).toContain('foot');
    expect(filterOf('motor')).not.toBe(filterOf('bike'));
  });

  it('adapte les couleurs au thème', () => {
    const background = (theme: (typeof THEMES)[number]) =>
      buildStyle({ theme, base: 'vector', overlays: DEFAULT_OVERLAYS }, CONTOUR_URL).layers.find(
        (l) => l.id === 'vec-background',
      );
    expect(JSON.stringify(background('light'))).not.toBe(JSON.stringify(background('night')));
  });
});
