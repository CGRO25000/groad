import { ListChecks, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { formatDistance, formatDuration } from '@/lib/format';
import { seekFlyover, setFlySpeed, stopFlyover, toggleFlyover } from './flyoverController';
import { FlyoverDetails } from './FlyoverDetails';
import { FLY_SPEEDS } from './flyoverMath';
import { useFlyoverStore } from './flyoverStore';

const ROUND = 'grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent';

const filmLength = (seconds: number): string => (seconds < 60 ? `${Math.round(seconds)} s` : formatDuration(seconds));

// Commandes du survol 3D : lecture, position dans le parcours, vitesse et arrêt.
export function FlyoverBar() {
  const name = useFlyoverStore((s) => s.name);
  const playing = useFlyoverStore((s) => s.playing);
  const progress = useFlyoverStore((s) => s.progress);
  const speed = useFlyoverStore((s) => s.speed);
  const totalM = useFlyoverStore((s) => s.totalM);
  const durationS = useFlyoverStore((s) => s.durationS);
  const ended = progress >= 1;
  const percent = Math.round(progress * 100);
  const [details, setDetails] = useState(false);

  return (
    <section
      aria-label="Survol 3D"
      className="edge-l edge-r absolute bottom-[calc(var(--safe-bottom)+0.75rem)] z-20 mx-auto w-[min(32rem,calc(100vw-1.5rem))] space-y-1 rounded-3xl bg-surface/95 p-2 shadow-lg ring-1 ring-line"
    >
      {details && <FlyoverDetails />}
      <div className="flex items-center gap-2 pl-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</p>
        <p className="shrink-0 text-xs text-muted tabular-nums">
          {formatDistance(totalM * progress)} / {formatDistance(totalM)}
        </p>
        <button
          type="button"
          aria-label="Détails du trajet"
          title="Détails du trajet"
          aria-expanded={details}
          onClick={() => setDetails((value) => !value)}
          className={`${ROUND} ${details ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
        >
          <ListChecks className="size-5" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Arrêter le survol" title="Arrêter le survol" onClick={stopFlyover} className={`${ROUND} bg-surface-2`}>
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={ended ? 'Revoir le survol' : playing ? 'Pause' : 'Lecture'}
          title={ended ? 'Revoir le survol' : playing ? 'Pause' : 'Lecture'}
          onClick={toggleFlyover}
          className={`${ROUND} bg-accent text-accent-fg`}
        >
          {ended ? <RotateCcw className="size-5" aria-hidden="true" /> : playing ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="size-5 fill-current" aria-hidden="true" />}
        </button>
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onChange={(e) => seekFlyover(Number(e.target.value) / 1000)}
          aria-label="Position dans le parcours"
          aria-valuetext={`${percent} %`}
          className="h-11 min-w-0 flex-1 accent-accent"
        />
      </div>
      <div className="flex items-center gap-1 pl-2">
        <div role="group" aria-label="Vitesse du survol" className="flex flex-1 gap-1">
          {FLY_SPEEDS.map((factor) => (
            <button
              key={factor}
              type="button"
              aria-pressed={speed === factor}
              onClick={() => setFlySpeed(factor)}
              className={`min-h-11 flex-1 rounded-2xl px-2 text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-accent ${
                speed === factor ? 'bg-accent text-accent-fg' : 'bg-surface-2'
              }`}
            >
              ×{factor}
            </button>
          ))}
        </div>
        <p className="w-20 shrink-0 text-right text-xs text-muted tabular-nums">≈ {filmLength(durationS)}</p>
      </div>
    </section>
  );
}
