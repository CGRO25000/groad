import type { PoiKind } from '@/features/poi/poi';
import { POI_INFO } from '@/features/poi/poi';
import type { SurfaceKind } from '@/features/routing/types';
import { coarseOf } from '@/features/routing/surfaces';
import type { Level } from '@/features/analysis/types';
import { MARK_INFO, type MarkKind } from '@/features/marks/marks';

export type RowKind = 'step' | 'attention' | 'poi' | 'mark';
export type StepKind = 'start' | 'turn' | 'surface' | 'via' | 'end';

// Ligne du road book : ce dont le dessin a besoin pour choisir son schéma.
export interface TulipRow {
  kind: RowKind;
  stepKind?: StepKind;
  surface?: SurfaceKind;
  // Écart signé entre le cap d'arrivée et le cap de sortie (positif = à droite).
  deltaDeg?: number;
  danger?: Level;
  poiKind?: PoiKind;
  markKind?: MarkKind;
  wp?: number;
}

const INK = '#111111';

// Direction de sortie dessinée : un demi-tour reste lisible en s'écartant un peu de la route d'arrivée.
export const drawnAngle = (deltaDeg: number): number => Math.max(-155, Math.min(155, deltaDeg));

function arrow(cx: number, cy: number, angleDeg: number, length: number, dashed: boolean): string {
  const a = (angleDeg * Math.PI) / 180;
  const ex = cx + length * Math.sin(a);
  const ey = cy - length * Math.cos(a);
  const head = 8;
  const left = a + (150 * Math.PI) / 180;
  const right = a - (150 * Math.PI) / 180;
  const p = (t: number) => `${(ex + head * Math.sin(t)).toFixed(1)},${(ey - head * Math.cos(t)).toFixed(1)}`;
  return (
    `<line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${INK}" stroke-width="5" stroke-linecap="round"${dashed ? ' stroke-dasharray="7 5"' : ''}/>` +
    `<polygon points="${ex.toFixed(1)},${ey.toFixed(1)} ${p(left)} ${p(right)}" fill="${INK}"/>`
  );
}

function warning(level: Level): string {
  return (
    `<polygon points="30,6 55,52 5,52" fill="#fde047" stroke="#b91c1c" stroke-width="4" stroke-linejoin="round"/>` +
    `<text x="30" y="46" text-anchor="middle" font-size="${level === 3 ? 20 : 26}" font-weight="900" font-family="monospace" fill="#b91c1c">${'!'.repeat(level)}</text>`
  );
}

const flag = `<line x1="18" y1="8" x2="18" y2="54" stroke="${INK}" stroke-width="4"/><polygon points="18,8 50,16 18,28" fill="${INK}"/>`;

// Schéma d'un point du road book, façon « tulipe » de rallye : on arrive par le bas, la flèche montre la sortie.
export function tulipSvg(row: TulipRow, size = 56): string {
  let inner: string;
  const dashed = row.surface !== undefined && coarseOf(row.surface) !== 'road';
  if (row.kind === 'attention') {
    inner = warning(row.danger ?? 1);
  } else if (row.kind === 'poi') {
    const info = POI_INFO[row.poiKind ?? 'other'];
    inner = `<circle cx="30" cy="30" r="22" fill="${info.color}"/><text x="30" y="39" text-anchor="middle" font-size="26" fill="#fff" font-family="sans-serif">${info.glyph}</text>`;
  } else if (row.kind === 'mark') {
    const info = MARK_INFO[row.markKind ?? 'spot'];
    inner = `<circle cx="30" cy="30" r="22" fill="${info.color}" stroke="#fff" stroke-width="3"/><text x="30" y="39" text-anchor="middle" font-size="26" fill="#fff" font-family="sans-serif">${info.glyph}</text>`;
  } else if (row.stepKind === 'end') {
    inner = flag;
  } else if (row.stepKind === 'start') {
    inner = `<line x1="30" y1="56" x2="30" y2="20" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><polygon points="30,6 20,22 40,22" fill="${INK}"/><circle cx="30" cy="48" r="5" fill="#fff" stroke="${INK}" stroke-width="3"/>`;
  } else if (row.stepKind === 'via') {
    inner = `<circle cx="30" cy="30" r="20" fill="#fff" stroke="${INK}" stroke-width="4"/><text x="30" y="38" text-anchor="middle" font-size="22" font-weight="900" font-family="monospace" fill="${INK}">${row.wp ?? ''}</text>`;
  } else if (row.stepKind === 'surface') {
    inner = `<line x1="30" y1="56" x2="30" y2="10" stroke="${INK}" stroke-width="5" stroke-linecap="round"${dashed ? ' stroke-dasharray="7 5"' : ''}/><line x1="12" y1="30" x2="48" y2="30" stroke="${INK}" stroke-width="3"/>`;
  } else {
    const delta = drawnAngle(row.deltaDeg ?? 0);
    inner =
      `<line x1="30" y1="58" x2="30" y2="32" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>` +
      arrow(30, 32, delta, 24, dashed) +
      `<circle cx="30" cy="32" r="4" fill="#fff" stroke="${INK}" stroke-width="3"/>`;
  }
  return `<svg viewBox="0 0 60 60" width="${size}" height="${size}" role="img" aria-hidden="true">${inner}</svg>`;
}
