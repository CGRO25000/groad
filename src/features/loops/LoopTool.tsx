import { Minus, Plus, RefreshCw, Repeat, Shuffle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDistance } from '@/lib/format';
import { canVary, generateLoop, otherLoop, useLoopStore } from './loopController';
import { clampLoopKm } from './loopPlan';

const CHIPS = [25, 50, 100];
const stepFor = (km: number) => (km < 20 ? 1 : km < 100 ? 5 : 10);

const ROUND =
  'grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

// Boucle de X km autour du départ choisi (adresse, point ou ma position).
export function LoopTool() {
  const [km, setKm] = useState(30);
  const status = useLoopStore((s) => s.status);
  const actualM = useLoopStore((s) => s.actualM);
  const message = useLoopStore((s) => s.message);
  const working = status === 'working';

  // La fermeture de l'éditeur efface le résultat de la dernière boucle.
  useEffect(() => () => useLoopStore.setState({ status: 'idle', actualM: null, message: null }), []);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 items-center rounded-2xl bg-surface-2">
          <button type="button" aria-label="Moins" disabled={working} onClick={() => setKm(clampLoopKm(km - stepFor(km - 1)))} className={ROUND}>
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={3}
            max={500}
            value={km}
            aria-label="Longueur de la boucle en kilomètres"
            onChange={(e) => setKm(e.target.value === '' ? 3 : clampLoopKm(Number(e.target.value)))}
            className="min-h-11 w-14 bg-transparent text-center text-base font-semibold tabular-nums outline-none"
          />
          <span className="text-sm text-muted">km</span>
          <button type="button" aria-label="Plus" disabled={working} onClick={() => setKm(clampLoopKm(km + stepFor(km)))} className={ROUND}>
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          disabled={working}
          aria-label={`Générer une boucle de ${km} km`}
          onClick={() => generateLoop(km)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
        >
          {working ? <RefreshCw className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : <Repeat className="size-4 shrink-0" aria-hidden="true" />}
          <span className="truncate">{working ? 'Calcul…' : 'Boucle'}</span>
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {CHIPS.map((value) => (
          <button
            key={value}
            type="button"
            disabled={working}
            onClick={() => setKm(value)}
            className={`min-h-11 rounded-full px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent ${km === value ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
          >
            {value} km
          </button>
        ))}
        {status === 'done' && actualM !== null && <span className="self-center text-xs text-muted tabular-nums">Boucle : {formatDistance(actualM)}</span>}
        {!working && status === 'done' && canVary() && (
          <button
            type="button"
            onClick={otherLoop}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Shuffle className="size-3.5" aria-hidden="true" />
            Autre
          </button>
        )}
      </div>
      {message && (
        <p className="text-sm text-danger" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
