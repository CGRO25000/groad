import { PALETTES, surfaceColorOf } from '@/features/map/style/palette';
import { useDisplayTheme } from '@/features/settings/displayTheme';
import type { SurfaceSplit } from '@/features/routing/types';
import { kindsIn, SURFACE_HINT, SURFACE_LABEL, splitTotalM } from '@/features/routing/surfaces';
import { formatDistance } from '@/lib/format';

const share = (value: number, total: number) => (total > 0 ? (100 * value) / total : 0);

// Répartition réelle de l'itinéraire calculé : route, pavés, piste empierrée, piste, terrain difficile, sentier.
export function SurfaceBar({ split }: { split: SurfaceSplit }) {
  const theme = useDisplayTheme();
  const palette = PALETTES[theme];
  const total = splitTotalM(split);
  if (total <= 0) return null;

  const parts = kindsIn(split).map((kind) => ({ key: kind, label: SURFACE_LABEL[kind], hint: SURFACE_HINT[kind], value: split[kind] ?? 0, color: surfaceColorOf(palette, kind) }));

  return (
    <div>
      <div
        role="img"
        aria-label={`Répartition : ${parts.map((p) => `${p.label} ${Math.round(share(p.value, total))} %`).join(', ')}`}
        className="flex h-2.5 overflow-hidden rounded-full bg-surface-2"
      >
        {parts.map((p) => (
          <div key={p.key} style={{ width: `${share(p.value, total)}%`, background: p.color }} />
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5" title={p.hint}>
            <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            {p.label} {Math.round(share(p.value, total))} % · {formatDistance(p.value)}
          </li>
        ))}
      </ul>
    </div>
  );
}
