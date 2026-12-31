import { useEffect, useMemo, useState } from 'react';
import type { LngLat } from '@/lib/geo';
import { formatDistance, formatElevation } from '@/lib/format';
import { useEditorStore } from './editorStore';
import { eleAtDistance } from './profileSeries';
import { SLOPE_BANDS, slopeRuns } from './slope';

interface Props {
  // Distance cumulée (m), altitude lissée (m) et coordonnées de chaque échantillon.
  dist: number[];
  ele: number[];
  coords: LngLat[];
  // Distance déjà parcourue (m) : marque la position du véhicule sur le profil.
  position?: number | null;
}

const W = 300;
const H = 100;

// Profil interactif : survoler ou toucher le graphique place un repère sur le tracé de la carte.
export function ElevationProfile({ dist, ele, coords, position = null }: Props) {
  const setCursor = useEditorStore((s) => s.setCursor);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    setCursor(hover === null ? null : (coords[hover] ?? null));
  }, [hover, coords, setCursor]);
  useEffect(() => () => setCursor(null), [setCursor]);

  const total = dist[dist.length - 1] || 1;
  const lo = Math.min(...ele);
  const hi = Math.max(...ele);
  const span = Math.max(hi - lo, 10);
  const y = (v: number) => H - 8 - ((v - lo) / span) * (H - 18);
  const runs = useMemo(() => slopeRuns(dist, ele), [dist, ele]);
  const x = (i: number) => ((dist[i] / total) * W).toFixed(1);
  const present = new Set(runs.map((r) => r.band));

  const moveTo = (clientX: number, rect: DOMRect) => {
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (ele.length - 1)));
  };

  let readout = `${formatDistance(total)} · ${formatElevation(lo)} – ${formatElevation(hi)}`;
  const here = position === null ? null : Math.min(total, Math.max(0, position));
  if (here !== null) readout = `Position ${formatDistance(here)} · ${formatElevation(eleAtDistance(dist, ele, here))} · parcours ${formatDistance(total)}`;
  if (hover !== null) {
    const a = Math.max(0, hover - 1);
    const b = Math.min(ele.length - 1, hover + 1);
    const slope = dist[b] > dist[a] ? ((ele[b] - ele[a]) / (dist[b] - dist[a])) * 100 : 0;
    readout = `${formatDistance(dist[hover])} · ${formatElevation(ele[hover])} · pente ${slope > 0 ? '+' : ''}${Math.round(slope)} %`;
  }

  return (
    <div>
      <div
        role="img"
        aria-label={`Profil altimétrique. ${readout}`}
        className="relative h-24 touch-none rounded-2xl bg-surface-2"
        onPointerDown={(e) => moveTo(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerMove={(e) => moveTo(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
          {runs.map((run) => {
            const points = ele.slice(run.from, run.to + 1).map((v, k) => `${x(run.from + k)},${y(v).toFixed(1)}`);
            const color = SLOPE_BANDS[run.band].color;
            return (
              <g key={`${run.from}-${run.band}`}>
                <polygon points={`${x(run.from)},${H} ${points.join(' ')} ${x(run.to)},${H}`} fill={color} fillOpacity="0.4" />
                <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
          {hover !== null && (
            <line
              x1={(dist[hover] / total) * W}
              x2={(dist[hover] / total) * W}
              y1="0"
              y2={H}
              className="stroke-fg"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {here !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface"
            style={{ left: `${(here / total) * 100}%`, top: `${(y(eleAtDistance(dist, ele, here)) / H) * 100}%` }}
          />
        )}
      </div>
      <p className="mt-1 text-center text-xs text-muted tabular-nums">{readout}</p>
      <div className="mt-2">
        <p className="mb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Pente du profil (%)</p>
        <ul aria-label="Légende des pentes" className="flex">
          {SLOPE_BANDS.map((band, i) => (
            <li key={band.label} className="min-w-0 flex-1">
              <span aria-hidden="true" className={`block h-2 ${i === 0 ? 'rounded-l-full' : ''} ${i === SLOPE_BANDS.length - 1 ? 'rounded-r-full' : ''} ${present.has(i) ? '' : 'opacity-35'}`} style={{ background: band.color }} />
              <span aria-hidden="true" className="block text-center text-[11px] text-muted tabular-nums">
                {band.short}
              </span>
              <span className="sr-only">{band.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
