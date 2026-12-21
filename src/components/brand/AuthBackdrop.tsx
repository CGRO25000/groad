// Fond des écrans d'accueil : courbes de niveau qui dérivent lentement et un itinéraire en pointillés parcouru par un point.

type Pt = [number, number];

// Courbe fermée lisse (Catmull-Rom converti en Bézier) autour d'un centre, à rayon ondulé.
function contour(cx: number, cy: number, radius: number, seed: number): string {
  const n = 12;
  const pts: Pt[] = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + 0.13 * Math.sin(3 * a + seed) + 0.08 * Math.sin(5 * a + seed * 1.7);
    return [cx + radius * k * Math.cos(a), cy + radius * k * Math.sin(a) * 0.78];
  });
  const at = (i: number) => pts[(i + n) % n];
  let d = `M${at(0)[0].toFixed(1)} ${at(0)[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

const CONTOURS = Array.from({ length: 9 }, (_, i) => contour(720, 400, 50 + i * 52, i * 0.6));
const ROUTE = 'M-40 560C140 500 220 640 400 560S660 420 820 450 1000 330 1060 300';

export function AuthBackdrop() {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-surface">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_30%,color-mix(in_srgb,var(--c-accent)_16%,transparent),transparent_60%)]" />
      <svg viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <g className="contour-drift" fill="none" stroke="var(--c-line)" strokeWidth="1.4" opacity=".8">
          {CONTOURS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <path d={ROUTE} fill="none" stroke="var(--c-accent)" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 14" opacity=".55" className="route-flow" />
        {!still && (
          <circle r="7" fill="var(--c-accent)">
            <animateMotion dur="16s" repeatCount="indefinite" path={ROUTE} />
          </circle>
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-surface to-transparent" />
    </div>
  );
}
