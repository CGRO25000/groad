import { Gauge, X } from 'lucide-react';
import { cardinal } from '@/lib/geo';
import { gradePercent, levelOf, PITCH_LIMITS, ROLL_LIMITS, type Mounting, type TiltLevel } from './tilt';
import { useTiltStore } from './tiltStore';
import { useTiltSensor } from './useTiltSensor';

const LEVEL_CLASS: Record<TiltLevel, string> = { ok: 'text-fg', warn: 'text-accent', danger: 'text-danger' };
const LEVEL_NOTE: Record<TiltLevel, string> = { ok: '', warn: 'Prudence', danger: 'Danger de basculement' };

const MOUNTINGS: { id: Mounting; label: string }[] = [
  { id: 'upright', label: 'Debout, face à moi' },
  { id: 'flat', label: 'À plat, haut vers l’avant' },
];

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n))}°`;

function Vehicle({ rotate, side }: { rotate: number; side: boolean }) {
  // Vue de derrière (dévers) ou de côté, avant à droite (tangage) : la silhouette penche, le sol reste horizontal.
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true" className="h-16 w-full">
      <line x1="6" y1="62" x2="114" y2="62" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
      <g transform={`rotate(${rotate} 60 62)`} fill="currentColor">
        {side ? (
          <>
            <rect x="30" y="30" width="60" height="22" rx="7" />
            <rect x="58" y="22" width="22" height="12" rx="4" opacity=".7" />
            <circle cx="42" cy="54" r="8" />
            <circle cx="80" cy="54" r="8" />
          </>
        ) : (
          <>
            <rect x="38" y="24" width="44" height="28" rx="7" />
            <rect x="28" y="42" width="11" height="20" rx="3" />
            <rect x="81" y="42" width="11" height="20" rx="3" />
          </>
        )}
      </g>
    </svg>
  );
}

function Rose({ heading }: { heading: number | null }) {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className="size-20 shrink-0">
      <circle r="44" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
      <g transform={`rotate(${heading === null ? 0 : -heading})`} className={heading === null ? 'opacity-30' : ''}>
        {(['N', 'E', 'S', 'O'] as const).map((l, i) => (
          <text key={l} x="0" y="-30" transform={`rotate(${i * 90})`} textAnchor="middle" fontSize="14" fontWeight="700" fill={l === 'N' ? '#ef4444' : 'currentColor'}>
            {l}
          </text>
        ))}
        <polygon points="0,-20 5,0 -5,0" fill="#ef4444" />
        <polygon points="0,20 5,0 -5,0" fill="currentColor" opacity=".5" />
      </g>
      <polygon points="0,-48 6,-40 -6,-40" fill="var(--c-accent)" />
    </svg>
  );
}

// Inclinomètre (pente et dévers) et boussole d'après les capteurs du téléphone fixé sur le véhicule.
export function TiltCard() {
  const open = useTiltStore((s) => s.open);
  const status = useTiltStore((s) => s.status);
  const raw = useTiltStore((s) => s.raw);
  const heading = useTiltStore((s) => s.heading);
  const mounting = useTiltStore((s) => s.mounting);
  const offsetPitch = useTiltStore((s) => s.offsetPitch);
  const offsetRoll = useTiltStore((s) => s.offsetRoll);
  useTiltSensor(open);

  if (!open) return null;
  const pitch = raw ? raw.pitchDeg - offsetPitch : null;
  const roll = raw ? raw.rollDeg - offsetRoll : null;
  const pitchLevel = pitch === null ? 'ok' : levelOf(pitch, PITCH_LIMITS);
  const rollLevel = roll === null ? 'ok' : levelOf(roll, ROLL_LIMITS);
  const calibrated = offsetPitch !== 0 || offsetRoll !== 0;
  const note = status === 'denied' ? "Accès aux capteurs refusé : autorisez-le dans les réglages du navigateur, puis rouvrez l'inclinomètre." : status === 'unsupported' ? "Cet appareil ou ce navigateur n'a pas de capteur d'orientation." : status === 'asking' ? 'Autorisez l’accès aux capteurs de mouvement…' : null;

  return (
    <section aria-label="Inclinomètre et boussole" className="pointer-events-auto w-full space-y-3 rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line backdrop-blur-md">
      <div className="flex items-center gap-2">
        <Gauge className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Inclinomètre</h2>
        <button type="button" aria-label="Fermer l’inclinomètre" onClick={() => useTiltStore.getState().setOpen(false)} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      {note ? (
        <p className="text-sm text-muted" role="status">
          {note}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3" role="status">
          <div className={LEVEL_CLASS[pitchLevel]}>
            <Vehicle rotate={pitch === null ? 0 : -pitch} side />
            <div className="text-2xl leading-7 font-semibold tabular-nums">{pitch === null ? '—' : signed(pitch)}</div>
            <div className="text-[10px] tracking-wide text-muted uppercase">Pente {pitch !== null && `· ${Math.round(gradePercent(pitch))} %`}</div>
            {pitchLevel !== 'ok' && <div className="text-xs font-semibold">{LEVEL_NOTE[pitchLevel]}</div>}
          </div>
          <div className={LEVEL_CLASS[rollLevel]}>
            <Vehicle rotate={roll ?? 0} side={false} />
            <div className="text-2xl leading-7 font-semibold tabular-nums">{roll === null ? '—' : `${Math.abs(Math.round(roll))}° ${Math.abs(roll) < 1 ? '' : roll > 0 ? 'droite' : 'gauche'}`}</div>
            <div className="text-[10px] tracking-wide text-muted uppercase">Dévers</div>
            {rollLevel !== 'ok' && <div className="text-xs font-semibold">{LEVEL_NOTE[rollLevel]}</div>}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3">
        <Rose heading={heading} />
        <div className="min-w-0">
          <div className="text-2xl leading-7 font-semibold tabular-nums">{heading === null ? '—' : `${Math.round(heading)}° ${cardinal(heading)}`}</div>
          <div className="text-[10px] tracking-wide text-muted uppercase">Cap du véhicule</div>
          {heading === null && status === 'live' && <p className="text-xs text-muted">Boussole indisponible sur cet appareil.</p>}
        </div>
      </div>

      <div role="radiogroup" aria-label="Position du téléphone" className="flex flex-wrap gap-1.5">
        {MOUNTINGS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={mounting === id}
            onClick={() => useTiltStore.getState().setMounting(id)}
            className={`min-h-11 rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${mounting === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!raw}
          onClick={() => useTiltStore.getState().calibrate()}
          className="min-h-11 flex-1 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
        >
          Mettre à zéro
        </button>
        {calibrated && (
          <button type="button" onClick={() => useTiltStore.getState().resetCalibration()} className="min-h-11 flex-1 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">
            Retirer le zéro
          </button>
        )}
      </div>
      <p className="text-xs text-muted">Fixez le téléphone sans jeu, véhicule sur sol plat, puis « Mettre à zéro ». Les seuils de prudence sont indicatifs : jugez le terrain et la machine.</p>
    </section>
  );
}
