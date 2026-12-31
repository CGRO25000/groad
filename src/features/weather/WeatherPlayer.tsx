import { Pause, Play, RotateCcw } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@/features/routes/editorStore';
import { showRoute } from '@/features/routes/routeActions';
import type { Route } from '@/features/routes/types';
import { formatDistance } from '@/lib/format';
import type { LngLat } from '@/lib/geo';
import { PLAY_MS, positionAt, readingAlong, SCENE_COLOR, SCENE_LABEL, sceneOf, timelineGradient, type Along } from './animation';
import { clock, num } from './format';
import { describeCode } from './plan';
import { WeatherScene } from './WeatherScene';

const Scene = memo(WeatherScene);

// Image fixe tous les 40 ms : assez fluide pour le ciel, léger pour la carte.
const FRAME_MS = 40;

interface Props {
  route: Route;
  forecast: Along;
  line: LngLat[];
  cum: number[];
  depMs: number;
  durationMs: number;
}

// Météo en direct le long du trajet : un curseur avance du départ à l'arrivée à l'heure de passage prévue, le ciel change avec les prévisions, et le repère suit le tracé sur la carte.
export function WeatherPlayer({ route, forecast, line, cum, depMs, durationMs }: Props) {
  const total = cum.at(-1) ?? 0;
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const value = useRef(0);
  value.current = progress;
  const shown = useRef(false);

  const timeline = useMemo(() => timelineGradient(forecast, total, depMs, durationMs), [forecast, total, depMs, durationMs]);
  const alongM = total * progress;
  const ms = depMs + durationMs * progress;
  const reading = useMemo(() => readingAlong(forecast, alongM, ms), [forecast, alongM, ms]);
  const scene = useMemo(() => sceneOf(reading), [reading]);
  const point = useMemo(() => positionAt(line, cum, progress), [line, cum, progress]);

  useEffect(() => {
    useEditorStore.getState().setCursor(point);
  }, [point]);
  useEffect(() => () => useEditorStore.getState().setCursor(null), []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (now - last >= FRAME_MS) {
        const next = Math.min(1, value.current + (now - last) / PLAY_MS);
        last = now;
        setProgress(next);
        if (next >= 1) {
          setPlaying(false);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const toggle = () => {
    if (!playing && progress >= 1) setProgress(0);
    if (!playing && !shown.current) {
      shown.current = true;
      showRoute(route);
    }
    setPlaying(!playing);
  };

  const label = SCENE_LABEL[scene.kind];
  const where = `km ${(alongM / 1000).toFixed(alongM >= 100_000 ? 0 : 1)} · ${clock(ms)}`;
  const finished = progress >= 1 && !playing;

  return (
    <div role="group" aria-label="Animation de la météo sur le trajet" className="space-y-2.5">
      <Scene scene={scene} windKmh={reading?.windKmh ?? null} />

      <div role="group" aria-label="Météo à la position choisie" className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm tabular-nums">
        <span className="font-semibold">{where}</span>
        {reading ? (
          <span className="min-w-0 flex-1">
            {describeCode(reading.code)} · {num(reading.tempC)} °C · pluie {num(reading.precipMm, 1)} mm/h · vent {num(reading.windKmh)} km/h
          </span>
        ) : (
          <span className="text-muted">hors période de prévision</span>
        )}
      </div>

      <div className="space-y-1">
        <div aria-hidden="true" className="h-3 w-full rounded-full ring-1 ring-line" style={{ background: timeline.css }} />
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onChange={(e) => {
            setPlaying(false);
            setProgress(Number(e.target.value) / 1000);
          }}
          aria-label="Position sur le trajet"
          aria-valuetext={`${where}, ${label}, ${formatDistance(alongM)} parcourus`}
          className="h-11 w-full accent-accent"
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
        >
          {playing ? <Pause className="size-4" aria-hidden="true" /> : finished ? <RotateCcw className="size-4" aria-hidden="true" /> : <Play className="size-4 fill-current" aria-hidden="true" />}
          {playing ? 'Pause' : finished ? 'Revoir la météo du trajet' : progress > 0 ? 'Reprendre' : 'Lancer la météo du trajet'}
        </button>
      </div>

      <ul aria-label="Couleurs de la frise" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {[...new Set(timeline.kinds)].map((kind) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: SCENE_COLOR[kind] }} />
            {SCENE_LABEL[kind]}
          </li>
        ))}
      </ul>
    </div>
  );
}
