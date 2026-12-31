import type { CSSProperties } from 'react';
import type { Scene, SceneKind } from './animation';

const SKY: Record<SceneKind, string> = {
  none: 'linear-gradient(#e2e8f0, #cbd5e1)',
  clear: 'linear-gradient(#38bdf8, #bae6fd)',
  partly: 'linear-gradient(#60a5fa, #bfdbfe)',
  cloudy: 'linear-gradient(#94a3b8, #cbd5e1)',
  fog: 'linear-gradient(#cbd5e1, #e2e8f0)',
  rain: 'linear-gradient(#475569, #94a3b8)',
  snow: 'linear-gradient(#94a3b8, #e2e8f0)',
  storm: 'linear-gradient(#1e1b4b, #475569)',
};

const CLOUD_COLOR: Partial<Record<SceneKind, string>> = { partly: 'rgb(255 255 255 / 0.95)', cloudy: 'rgb(255 255 255 / 0.9)', snow: 'rgb(241 245 249 / 0.9)', rain: 'rgb(203 213 225)', storm: 'rgb(100 116 139)' };

const CLOUDS: Partial<Record<SceneKind, { top: number; delay: number; scale: number }[]>> = {
  partly: [{ top: 14, delay: -9, scale: 1 }],
  cloudy: [
    { top: 8, delay: -6, scale: 1.1 },
    { top: 34, delay: -19, scale: 0.85 },
    { top: 18, delay: -28, scale: 1.3 },
  ],
  snow: [
    { top: 4, delay: -8, scale: 1.2 },
    { top: 16, delay: -22, scale: 1 },
  ],
  rain: [
    { top: 2, delay: -7, scale: 1.3 },
    { top: 14, delay: -18, scale: 1 },
    { top: 4, delay: -29, scale: 1.4 },
  ],
  storm: [
    { top: 0, delay: -5, scale: 1.5 },
    { top: 10, delay: -17, scale: 1.2 },
    { top: 2, delay: -27, scale: 1.6 },
  ],
};

const vars = (values: Record<string, string>): CSSProperties => values as CSSProperties;

function Cloud({ color, top, delay, scale, seconds }: { color: string; top: number; delay: number; scale: number; seconds: number }) {
  const bump = { background: color } satisfies CSSProperties;
  return (
    <div className="wx-cloud absolute left-0" style={{ top: `${top}%`, animationDelay: `${delay}s`, ...vars({ '--wx-speed': `${seconds}s` }) }}>
      <div className="relative" style={{ transform: `scale(${scale})`, transformOrigin: 'left top' }}>
        <span className="block h-6 w-20 rounded-full" style={bump} />
        <span className="absolute -top-3 left-3 block size-10 rounded-full" style={bump} />
        <span className="absolute -top-5 left-9 block size-11 rounded-full" style={bump} />
        <span className="absolute -top-2 left-14 block size-8 rounded-full" style={bump} />
      </div>
    </div>
  );
}

function Sun() {
  return (
    <div className="absolute top-3 right-6 size-14">
      <div className="wx-sun absolute inset-0">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="absolute top-0 left-1/2 block h-3 w-1 -translate-x-1/2 rounded bg-yellow-200" style={{ transform: `translateX(-50%) rotate(${i * 45}deg)`, transformOrigin: '50% 28px' }} />
        ))}
      </div>
      <span className="absolute inset-2.5 block rounded-full bg-yellow-300 shadow-[0_0_28px_10px_rgb(253_224_71_/_0.55)]" />
    </div>
  );
}

function Rain({ intensity, windKmh }: { intensity: number; windKmh: number }) {
  const count = Math.round(10 + 26 * intensity);
  const slant = Math.min(Math.max(windKmh, 0), 60) / 60 * 36;
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="wx-drop absolute top-0 block w-px rounded-full bg-sky-100"
          style={{ left: `${(i * 37 + 5) % 100}%`, height: `${10 + (i % 3) * 5}px`, opacity: 0.55 + (i % 4) * 0.12, animationDelay: `-${((i % 7) * 0.11).toFixed(2)}s`, ...vars({ '--wx-dx': `${slant}px`, '--wx-speed': `${(0.95 - 0.45 * intensity).toFixed(2)}s` }) }}
        />
      ))}
    </>
  );
}

function Snow({ intensity, windKmh }: { intensity: number; windKmh: number }) {
  const count = Math.round(12 + 24 * intensity);
  const slant = Math.min(Math.max(windKmh, 0), 60) / 60 * 24;
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="wx-flake absolute top-0 block rounded-full bg-white"
          style={{ left: `${(i * 29 + 7) % 100}%`, width: `${3 + (i % 3)}px`, height: `${3 + (i % 3)}px`, animationDelay: `-${((i % 9) * 0.35).toFixed(2)}s`, ...vars({ '--wx-dx': `${slant + (i % 2 ? 10 : -10)}px`, '--wx-speed': `${(3.8 - 1.2 * intensity).toFixed(2)}s` }) }}
        />
      ))}
    </>
  );
}

function Fog() {
  return (
    <>
      {[28, 50, 70].map((top, i) => (
        <span key={top} className="wx-cloud absolute left-0 block h-5 w-3/4 rounded-full bg-white/60 blur-md" style={{ top: `${top}%`, animationDelay: `${-i * 9}s`, ...vars({ '--wx-speed': `${26 + i * 8}s` }) }} />
      ))}
    </>
  );
}

// Le ciel à l'endroit où l'on est : soleil, nuages, pluie, neige, brouillard ou orage, qui bougent avec le vent. Décoratif : la météo est aussi écrite à côté.
export function WeatherScene({ scene, windKmh }: { scene: Scene; windKmh: number | null }) {
  const wind = windKmh ?? 0;
  const seconds = Math.max(12, 40 - wind * 0.5);
  const clouds = CLOUDS[scene.kind] ?? [];
  const color = CLOUD_COLOR[scene.kind] ?? 'white';
  return (
    <div aria-hidden="true" className="pointer-events-none relative h-28 overflow-hidden rounded-2xl" style={{ background: SKY[scene.kind] }}>
      {(scene.kind === 'clear' || scene.kind === 'partly') && <Sun />}
      {clouds.map((cloud, i) => (
        <Cloud key={i} color={color} top={cloud.top} delay={cloud.delay} scale={cloud.scale} seconds={seconds} />
      ))}
      {scene.kind === 'fog' && <Fog />}
      {(scene.kind === 'rain' || scene.kind === 'storm') && <Rain intensity={scene.intensity} windKmh={wind} />}
      {scene.kind === 'snow' && <Snow intensity={scene.intensity} windKmh={wind} />}
      {scene.kind === 'storm' && <span className="wx-flash absolute inset-0 block bg-white/70" />}
    </div>
  );
}
