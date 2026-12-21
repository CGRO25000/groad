import type { ReactNode, SVGProps } from 'react';
import { useDisplayTheme } from '@/features/settings/displayTheme';
import { useLayersStore } from './layersStore';
import { PALETTES, type Palette } from './style/palette';

interface Entry {
  label: string;
  sample: (p: Palette) => ReactNode;
}

const line = (stroke: string, width: number, extra: SVGProps<SVGLineElement> = {}) => (
  <line x1="3" y1="10" x2="37" y2="10" stroke={stroke} strokeWidth={width} {...extra} />
);

const ROADS: Entry[] = [
  {
    label: 'Route goudronnée',
    sample: (p) => (
      <>
        {line(p.roadCasing, 7)}
        {line(p.roadMinor, 5)}
      </>
    ),
  },
];

const TRACKS: Entry[] = [
  { label: 'Route non goudronnée', sample: (p) => line(p.roadUnpaved, 4, { strokeDasharray: '7 3' }) },
  {
    label: 'Piste, chemin forestier ou agricole',
    sample: (p) => (
      <>
        {line(p.trackCasing, 7, { strokeLinecap: 'round' })}
        {line(p.trackSolid, 4, { strokeLinecap: 'round' })}
      </>
    ),
  },
  { label: 'Sentier', sample: (p) => line(p.trackPath, 3, { strokeDasharray: '5 4' }) },
  {
    label: 'Accès restreint ou privé (selon OSM)',
    sample: (p) => line(p.restricted, 4, { strokeDasharray: '0.1 7', strokeLinecap: 'round' }),
  },
];

const CONTOUR: Entry = {
  label: 'Courbe de niveau',
  sample: (p) => (
    <>
      <line x1="3" y1="6" x2="37" y2="6" stroke={p.contour} strokeWidth="1" />
      <line x1="3" y1="14" x2="37" y2="14" stroke={p.contourMajor} strokeWidth="2" />
    </>
  ),
};

const RESTRICTED: Entry = {
  label: 'Accès restreint (couche dédiée, selon OSM)',
  sample: (p) => line(p.restricted, 4, { strokeDasharray: '7 4' }),
};

const AREAS: Entry[] = [
  { label: 'Forêt', sample: (p) => <rect x="8" y="3" width="24" height="14" rx="3" fill={p.wood} /> },
  { label: 'Eau', sample: (p) => <rect x="8" y="3" width="24" height="14" rx="3" fill={p.water} /> },
];

export function Legend() {
  const theme = useDisplayTheme();
  const base = useLayersStore((s) => s.base);
  const overlays = useLayersStore((s) => s.overlays);
  const palette = PALETTES[theme];

  const entries: Entry[] = [
    ...(base === 'vector' ? ROADS : []),
    ...(overlays.tracks ? TRACKS : []),
    ...(overlays.restricted ? [RESTRICTED] : []),
    ...(overlays.contours ? [CONTOUR] : []),
    ...(base === 'vector' ? AREAS : []),
  ];

  if (entries.length === 0) {
    return <p className="text-sm text-muted">Activez « Pistes et chemins » ou le fond vectoriel pour afficher la légende.</p>;
  }

  return (
    <ul className="space-y-2">
      {entries.map((entry) => (
        <li key={entry.label} className="flex items-center gap-3 text-sm">
          <svg viewBox="0 0 40 20" className="h-5 w-10 shrink-0" aria-hidden="true">
            {entry.sample(palette)}
          </svg>
          <span>{entry.label}</span>
        </li>
      ))}
    </ul>
  );
}
