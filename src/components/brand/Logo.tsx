import { useId } from 'react';

interface Props {
  size?: number | string;
  // Trace la route, puis fait apparaître le point de position.
  animated?: boolean;
  // Onde discrète autour du point de position, en boucle.
  pulse?: boolean;
  // Sans la tuile sombre : le G seul, pour un fond déjà sombre.
  bare?: boolean;
  // Le nom « Groad » est déjà écrit à côté : le logo est alors ignoré des lecteurs d'écran.
  decorative?: boolean;
  className?: string;
}

const ROAD = 'M354 174A128 128 0 1 0 384 256H286';

// Logo Groad : un G dessiné comme une route, avec sa ligne centrale et le point de position.
export function Logo({ size = 96, animated = false, pulse = false, bare = false, decorative = false, className = '' }: Props) {
  const clip = useId();
  return (
    <svg
      viewBox={bare ? '96 96 320 320' : '0 0 512 512'}
      width={size}
      height={size}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Groad'}
      aria-hidden={decorative ? true : undefined}
      className={`${animated ? 'logo-anim' : ''} ${pulse ? 'logo-pulse' : ''} ${className}`.trim()}
    >
      {!bare && (
        <>
          <defs>
            <clipPath id={clip}>
              <rect width="512" height="512" rx="112" />
            </clipPath>
          </defs>
          <rect width="512" height="512" rx="112" fill="#1e2126" />
          <g clipPath={`url(#${clip})`} className="logo-peaks">
            <path d="M0 410 150 262 232 340 322 236 512 430V512H0Z" fill="#262b32" />
            <path d="M150 262 176 288 160 296 150 284 136 296 124 288Z" fill="#323943" />
          </g>
        </>
      )}
      <path className="logo-road" pathLength="1" d={ROAD} fill="none" stroke="#ff8a1f" strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" />
      <path className="logo-dash" d={ROAD} fill="none" stroke="#1e2126" strokeWidth="5" strokeDasharray="10 18" opacity=".85" />
      <circle className="logo-ping" cx="286" cy="256" r="15" fill="none" stroke="#ff8a1f" strokeWidth="4" />
      <g className="logo-puck">
        <circle cx="286" cy="256" r="15" fill="#eceef1" />
        <circle cx="286" cy="256" r="6" fill="#ff8a1f" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`font-extrabold tracking-tight ${className}`.trim()}>Groad</span>;
}
