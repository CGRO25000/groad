import { PALETTES, surfaceColorOf } from '@/features/map/style/palette';
import { useDisplayTheme } from '@/features/settings/displayTheme';
import type { SurfaceKind } from '@/features/routing/types';
import { SURFACE_HINT, SURFACE_LABEL, SURFACE_ORDER } from '@/features/routing/surfaces';

// Couleurs des types de voie le long d'un itinéraire calculé ; sans liste, tous les types sont montrés.
export function SurfaceLegend({ kinds }: { kinds?: readonly SurfaceKind[] }) {
  const palette = PALETTES[useDisplayTheme()];
  const shown = kinds ? SURFACE_ORDER.filter((kind) => kinds.includes(kind)) : SURFACE_ORDER;
  return (
    <ul aria-label="Légende des types de voie" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {shown.map((kind) => (
        <li key={kind} className="flex items-center gap-1.5" title={SURFACE_HINT[kind]}>
          <span className="h-1 w-5 rounded-full" style={{ background: surfaceColorOf(palette, kind) }} aria-hidden="true" />
          {SURFACE_LABEL[kind]}
        </li>
      ))}
    </ul>
  );
}
