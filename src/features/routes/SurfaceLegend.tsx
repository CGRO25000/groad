import { PALETTES, surfaceColorOf } from '@/features/map/style/palette';
import { useDisplayTheme } from '@/features/settings/displayTheme';
import type { SurfaceKind } from '@/features/routing/types';
import { SURFACE_HINT, SURFACE_LABEL, SURFACE_ORDER } from '@/features/routing/surfaces';

// Couleurs des types de voie le long d'un itinéraire calculé ; sans liste, tous les types sont montrés.
export function SurfaceLegend({ kinds }: { kinds?: readonly SurfaceKind[] }) {
  const palette = PALETTES[useDisplayTheme()];
  const shown = kinds ? SURFACE_ORDER.filter((kind) => kinds.includes(kind)) : SURFACE_ORDER;
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Type de voie</p>
      <ul aria-label="Légende des types de voie" className="flex flex-wrap gap-1.5 text-xs">
        {shown.map((kind) => (
          <li key={kind} className="flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pr-2.5 pl-2 text-fg" title={SURFACE_HINT[kind]}>
            <span className="h-1.5 w-5 rounded-full" style={{ background: surfaceColorOf(palette, kind) }} aria-hidden="true" />
            {SURFACE_LABEL[kind]}
          </li>
        ))}
      </ul>
    </div>
  );
}
