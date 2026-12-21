import type { LngLat } from '@/lib/geo';

// Repère posé en roulant : un geste pour le noter, puis le type, une note et des photos quand on a un moment.
export const MARK_KINDS = ['spot', 'danger', 'passage', 'gate', 'water', 'view', 'camp'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

interface KindInfo {
  label: string;
  glyph: string;
  color: string;
}

export const MARK_INFO: Record<MarkKind, KindInfo> = {
  spot: { label: 'Repère', glyph: '📍', color: '#475569' },
  danger: { label: 'Danger', glyph: '⚠', color: '#dc2626' },
  passage: { label: 'Passage difficile', glyph: '!', color: '#ea580c' },
  gate: { label: 'Barrière, portail', glyph: '🚧', color: '#a16207' },
  water: { label: 'Source, eau', glyph: '💧', color: '#2563eb' },
  view: { label: 'Point de vue', glyph: '🔭', color: '#0d9488' },
  camp: { label: 'Bivouac', glyph: '⛺', color: '#16a34a' },
};

export interface Mark {
  id: string;
  kind: MarkKind;
  lngLat: LngLat;
  note?: string;
  at: number;
  // Altitude et précision GPS au moment du repère.
  eleM?: number | null;
  accuracyM?: number;
}

export const MAX_MARK_NOTE = 400;
// Un repère à moins de cette distance du tracé apparaît dans le road book du parcours.
export const MARK_NEAR_M = 75;

const ID = /^[\w-]{1,80}$/;
const num = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);

// Relit un repère venu d'une sauvegarde : tout est contrôlé.
export function sanitizeMark(v: unknown): Mark {
  if (typeof v !== 'object' || v === null) throw new Error('repère invalide');
  const r = v as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id)) throw new Error('identifiant invalide');
  const [lng, lat] = Array.isArray(r.lngLat) ? r.lngLat : [];
  const lngV = num(lng, -180, 180);
  const latV = num(lat, -90, 90);
  if (lngV === undefined || latV === undefined) throw new Error('position invalide');
  const kind = (MARK_KINDS as readonly unknown[]).includes(r.kind) ? (r.kind as MarkKind) : 'spot';
  return {
    id: r.id,
    kind,
    lngLat: [lngV, latV],
    note: typeof r.note === 'string' && r.note.trim() ? r.note.trim().slice(0, MAX_MARK_NOTE) : undefined,
    at: num(r.at, 0, 1e15) ?? 0,
    eleM: r.eleM === null ? null : num(r.eleM, -1000, 10000),
    accuracyM: num(r.accuracyM, 0, 100000),
  };
}
