import { GLYPHS_URL, TERRARIUM_URL } from '@/features/map/style/sources';
import type { LngLat } from '@/lib/geo';
import { cacheKey } from './cacheKey';
import { tilesNearLine, tileUrl } from './tiles';

export const VECTOR_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';

// Rayon (m) du couloir téléchargé de chaque côté du parcours, par niveau de zoom : étroit en bas (détail), large en haut (vue d'ensemble).
const VECTOR_RADIUS: Record<number, number> = {
  4: 40_000, 5: 40_000, 6: 40_000, 7: 40_000, 8: 25_000, 9: 18_000, 10: 12_000, 11: 8000, 12: 5000, 13: 3500, 14: 2500,
};
const DEM_RADIUS: Record<number, number> = { 7: 25_000, 8: 25_000, 9: 6000, 10: 6000, 11: 6000, 12: 6000, 13: 3000, 14: 1500, 15: 700 };

// Tailles moyennes relevées (corps décompressé, tel que gardé dans le cache) en région de relief ; c'est une estimation avant téléchargement.
const VECTOR_BYTES = 100_000;
const DEM_BYTES = 100_000;
const GLYPH_BYTES = 80_000;

// Au-delà, le téléchargement saturerait le stockage de l'appareil : on demande de le faire par parties.
export const MAX_TILES = 8000;

export interface TileJob {
  // Adresse réellement demandée au serveur, et clé sous laquelle la réponse est gardée.
  url: string;
  key: string;
}

export interface Plan {
  jobs: TileJob[];
  vector: number;
  relief: number;
  glyphs: number;
  estimateBytes: number;
  tooLarge: boolean;
}

// Polices et plages de caractères utiles à l'affichage des noms (latin) ; les autres plages se gardent à la volée quand elles sont vues en ligne.
const FONT_STACKS = ['Noto Sans Regular', 'Noto Sans Bold'];
const GLYPH_RANGES = ['0-255', '256-511', '8192-8447'];

export function glyphUrls(): string[] {
  return FONT_STACKS.flatMap((font) =>
    GLYPH_RANGES.map((range) => GLYPHS_URL.replace('{fontstack}', encodeURIComponent(font)).replace('{range}', range)),
  );
}

// Liste des tuiles à télécharger pour un tracé. vectorTemplate vient du TileJSON du service (sa version courante).
export function planCorridor(line: LngLat[], vectorTemplate: string, withRelief: boolean): Plan {
  const jobs: TileJob[] = [];
  let vector = 0;
  let relief = 0;
  let tooLarge = false;

  const add = (template: string, radii: Record<number, number>, kind: 'vector' | 'relief') => {
    for (const [zoom, radius] of Object.entries(radii)) {
      const budget = MAX_TILES + 1 - jobs.length;
      if (budget <= 0) {
        tooLarge = true;
        return;
      }
      const tiles = tilesNearLine(line, radius, Number(zoom), budget);
      if (tiles.length >= budget) tooLarge = true;
      for (const tile of tiles.slice(0, budget)) {
        const url = tileUrl(template, tile);
        jobs.push({ url, key: cacheKey(url) });
        if (kind === 'vector') vector++;
        else relief++;
      }
    }
  };

  add(vectorTemplate, VECTOR_RADIUS, 'vector');
  if (withRelief) add(TERRARIUM_URL, DEM_RADIUS, 'relief');
  if (jobs.length > MAX_TILES) tooLarge = true;

  const glyphs = glyphUrls();
  for (const url of glyphs) jobs.push({ url, key: cacheKey(url) });

  return {
    jobs,
    vector,
    relief,
    glyphs: glyphs.length,
    estimateBytes: vector * VECTOR_BYTES + relief * DEM_BYTES + glyphs.length * GLYPH_BYTES,
    tooLarge,
  };
}
