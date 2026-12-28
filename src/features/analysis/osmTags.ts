import type { Activity } from '@/features/routes/types';
import type { SurfaceKind } from '@/features/routing/types';
import type { EventKind, Level } from './types';

export type Tags = Record<string, string>;

// Un constat tiré des tags OSM d'une voie ou d'un nœud.
export interface Finding {
  kind: EventKind;
  level: Level;
  label: string;
}

// « highway=track surface=gravel » (format des tags renvoyés par BRouter).
export function parseTagString(text: string): Tags {
  const tags: Tags = {};
  for (const token of text.split(' ')) {
    const i = token.indexOf('=');
    if (i > 0) tags[token.slice(0, i)] = token.slice(i + 1);
  }
  return tags;
}

export const tagsToString = (tags: Tags): string =>
  Object.entries(tags)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');

const PATH_CLASSES = new Set(['path', 'bridleway', 'footway', 'cycleway', 'steps', 'pedestrian']);

const COBBLE_SURFACES = new Set(['cobblestone', 'sett', 'unhewn_cobblestone']);
const PAVED_SURFACES = new Set(['paved', 'asphalt', 'concrete', 'concrete:plates', 'concrete:lanes', 'paving_stones', 'chipseal', 'bricks', 'wood', 'metal']);
const GRAVEL_SURFACES = new Set(['gravel', 'fine_gravel', 'compacted']);
const DIRT_SURFACES = new Set(['unpaved', 'dirt', 'ground', 'earth', 'grass', 'grass_paver', 'clay', 'woodchips']);
const ROUGH_SURFACES = new Set(['sand', 'mud', 'snow', 'ice', 'rock', 'pebblestone', 'rocks', 'stone']);
const VERY_BAD = new Set(['very_bad', 'horrible', 'very_horrible', 'impassable']);

// Type de voie d'après les tags OSM : le revêtement décide quand il est connu, sinon la classe de la voie et le type de piste.
//   sentier · pavés · route (goudronnée) · piste empierrée (gravier, terre compactée) · piste (terre, herbe, non précisé) ·
//   terrain difficile (sable, boue, roche, neige, grade5, ornières).
export function classifyWayTags(text: string): SurfaceKind {
  const tags = parseTagString(text);
  const highway = tags.highway ?? '';
  if (PATH_CLASSES.has(highway)) return 'path';

  const surface = tags.surface ?? '';
  const tracktype = tags.tracktype ?? '';
  const veryBad = VERY_BAD.has(tags.smoothness ?? '');

  if (COBBLE_SURFACES.has(surface)) return 'cobble';
  if (PAVED_SURFACES.has(surface)) return 'road';
  if (ROUGH_SURFACES.has(surface)) return 'rough';
  if (GRAVEL_SURFACES.has(surface)) return veryBad ? 'rough' : 'gravel';
  if (DIRT_SURFACES.has(surface)) return tracktype === 'grade5' || veryBad ? 'rough' : 'track';

  // Revêtement inconnu : seul un chemin ou un type de piste renseigné laisse deviner un sol non goudronné.
  if (highway === 'track' || tracktype !== '') {
    if (tracktype === 'grade5' || veryBad) return 'rough';
    if (tracktype === 'grade1') return highway === 'track' ? 'gravel' : 'road';
    if (tracktype === 'grade2') return 'gravel';
    return 'track';
  }
  return 'road';
}

const MOTORIZED = new Set<Activity>(['4x4', 'moto', 'quad']);

// Du tag le plus précis au plus général : le premier présent décide.
const ACCESS_KEYS: Record<Activity, string[]> = {
  '4x4': ['motorcar', 'motor_vehicle', 'vehicle', 'access'],
  moto: ['motorcycle', 'motor_vehicle', 'vehicle', 'access'],
  quad: ['atv', 'motor_vehicle', 'vehicle', 'access'],
  vtt: ['bicycle', 'vehicle', 'access'],
  rando: ['foot', 'access'],
};

const OPEN = new Set(['yes', 'permissive', 'designated', 'official']);
const RESERVED = new Set(['destination', 'customers', 'delivery', 'agricultural', 'forestry']);

function restriction(tags: Tags, activity: Activity): Finding | null {
  for (const key of ACCESS_KEYS[activity]) {
    const value = tags[key];
    if (value === undefined) continue;
    if (OPEN.has(value)) return null;
    if (value === 'no') return { kind: 'restriction', level: 3, label: `Accès interdit (${key}=no)` };
    if (value === 'private') return { kind: 'restriction', level: 3, label: `Accès privé (${key}=private)` };
    if (RESERVED.has(value)) return { kind: 'restriction', level: 2, label: `Accès réservé (${key}=${value})` };
    return null;
  }
  return null;
}

const TRACKTYPE: Record<string, Level | 0> = { grade1: 0, grade2: 0, grade3: 1, grade4: 2, grade5: 3 };
const SMOOTHNESS: Record<string, Level> = { bad: 1, very_bad: 2, horrible: 3, very_horrible: 3, impassable: 3 };
const SOFT_SURFACE: Record<string, Level> = { pebblestone: 1, rock: 2, sand: 2, mud: 2, snow: 3, ice: 3 };
const SAC_SCALE: Record<string, Level> = {
  mountain_hiking: 1,
  demanding_mountain_hiking: 2,
  alpine_hiking: 3,
  demanding_alpine_hiking: 3,
  difficult_alpine_hiking: 3,
};

// Le plus mauvais état de la voie, avec sa cause.
// La voiture tout-terrain passe un cran en dessous : une piste de grade 5 est sérieuse pour elle, pas extrême.
const OFFROAD_CAPABLE = new Set<Activity>(['4x4']);

function roughness(tags: Tags, activity: Activity): Finding | null {
  const candidates: Finding[] = [];
  const relief = OFFROAD_CAPABLE.has(activity) ? 1 : 0;
  const add = (level: Level | 0 | undefined, label: string) => {
    const adjusted = level ? level - relief : 0;
    if (adjusted > 0) candidates.push({ kind: 'rough', level: adjusted as Level, label });
  };

  add(TRACKTYPE[tags.tracktype ?? ''], `Piste dégradée (tracktype=${tags.tracktype})`);
  add(SMOOTHNESS[tags.smoothness ?? ''], `Revêtement dégradé (smoothness=${tags.smoothness})`);
  add(SOFT_SURFACE[tags.surface ?? ''], `Sol difficile (surface=${tags.surface})`);
  if (activity === 'rando') add(SAC_SCALE[tags.sac_scale ?? ''], `Sentier technique (sac_scale=${tags.sac_scale})`);
  if (activity === 'vtt') {
    const scale = Number.parseInt(tags['mtb:scale'] ?? '', 10);
    if (scale >= 1) add(Math.min(3, scale) as Level, `Passage technique VTT (mtb:scale=${tags['mtb:scale']})`);
  }

  return candidates.reduce<Finding | null>((worst, c) => (!worst || c.level > worst.level ? c : worst), null);
}

const WIDE_VEHICLES = new Set<Activity>(['4x4']);

// Constats sur une voie pour le véhicule donné.
export function assessWay(tags: Tags, activity: Activity): Finding[] {
  const findings: Finding[] = [];

  const access = restriction(tags, activity);
  if (access) findings.push(access);

  const rough = roughness(tags, activity);
  if (rough) findings.push(rough);

  if (WIDE_VEHICLES.has(activity)) {
    const width = Number.parseFloat(tags.width ?? '');
    if (PATH_CLASSES.has(tags.highway ?? '') && tags.highway !== 'cycleway') {
      findings.push({ kind: 'narrow', level: 2, label: `Sentier étroit (highway=${tags.highway})` });
    } else if (Number.isFinite(width) && width < 2.5) {
      findings.push({ kind: 'narrow', level: 2, label: `Passage étroit (width=${tags.width})` });
    }
    const limit = ['maxwidth', 'maxheight', 'maxweight', 'maxlength'].find((key) => tags[key] !== undefined);
    if (limit) findings.push({ kind: 'limit', level: 1, label: `Limite de gabarit (${limit}=${tags[limit]})` });
  }

  // Un quad passe là où passe une moto, sauf sur un sentier trop étroit pour lui.
  if (activity === 'quad' && PATH_CLASSES.has(tags.highway ?? '') && tags.highway !== 'cycleway') {
    findings.push({ kind: 'narrow', level: 1, label: `Sentier étroit pour un quad (highway=${tags.highway})` });
  }

  if (tags.ford === 'yes' || tags.highway === 'ford') findings.push({ kind: 'ford', level: 2, label: 'Gué' });
  return findings;
}

const BARRIERS: Record<string, string> = {
  gate: 'portail',
  lift_gate: 'barrière levante',
  swing_gate: 'portail battant',
  sliding_gate: 'portail coulissant',
  bollard: 'borne',
  block: 'bloc',
  chain: 'chaîne',
  cattle_grid: 'grille à bétail',
  stile: 'échalier',
  kissing_gate: 'portillon',
  turnstile: 'tourniquet',
  motorcycle_barrier: 'chicane anti-moto',
  jersey_barrier: 'séparateur béton',
};

// Constats sur un nœud (barrière, gué).
export function assessNode(tags: Tags, activity: Activity): Finding[] {
  const findings: Finding[] = [];
  const barrier = tags.barrier;
  if (barrier && barrier in BARRIERS) {
    // Échaliers et portillons sont ordinaires pour un randonneur ou un vététiste.
    const level: Level = MOTORIZED.has(activity) ? 2 : 1;
    findings.push({ kind: 'barrier', level, label: `Barrière : ${BARRIERS[barrier]} (barrier=${barrier})` });
  }
  if (tags.ford === 'yes') findings.push({ kind: 'ford', level: 2, label: 'Gué' });
  return findings;
}
