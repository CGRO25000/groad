import { useMemo } from 'react';
import { LEVEL_COLOR, RATING_STYLE, RatingBadge } from '@/features/analysis/EventList';
import { KIND_INFO, RATING_LABEL, type Level, type Rating } from '@/features/analysis/types';
import { applyShift, shiftFor } from '@/features/calibration/calibration';
import { useCalibrationStore } from '@/features/calibration/calibrationStore';
import { formatDistance } from '@/lib/format';
import type { TripPlan } from './plan';
import { dayColor } from './tripMapStore';
import { tripDifficulty, tripProfile, type DifficultyDay, type TripProfile } from './tripStats';
import { Block } from './tripUi';

const W = 320;
const PAD_RIGHT = 6;
const ELE_TOP = 8;
const ELE_H = 72;
const BAND_H = 16;
const SPAN_H = 6;

const LEVEL_TEXT: Record<Level, string> = { 1: 'À signaler', 2: 'Attention', 3: 'Sérieux' };

interface Shown extends DifficultyDay {
  // Note affichée : la note brute ajustée d'après les retours de l'utilisateur pour ce véhicule.
  shown: Rating;
}

// Profil d'altitude de tout le voyage (un trait coloré par jour), surmonté des passages difficiles à partir du niveau « attention »
// et suivi d'une bande par jour à la couleur de sa difficulté, puis de la position de chaque passage difficile.
function Chart({ profile, days }: { profile: TripProfile | null; days: Shown[] }) {
  const totalM = Math.max(1, days[days.length - 1].endM);
  const left = profile ? 36 : 6;
  const x = (m: number) => left + (m / totalM) * (W - left - PAD_RIGHT);
  const eleBottom = ELE_TOP + ELE_H;
  const bandY = profile ? eleBottom + 6 : 4;
  const spanY = bandY + BAND_H + 3;
  const H = spanY + SPAN_H + 4;
  const range = profile ? Math.max(1, profile.maxEle - profile.minEle) : 1;
  const y = (ele: number) => ELE_TOP + (1 - (ele - profile!.minEle) / range) * ELE_H;
  const stages = profile ? [...new Set(profile.samples.map((s) => s.stage))] : [];
  const label = `${profile ? `Profil d'altitude et difficulté du voyage : de ${Math.round(profile.minEle)} à ${Math.round(profile.maxEle)} m` : 'Difficulté du voyage'} sur ${formatDistance(totalM)}. ${days.map((d) => `Jour ${d.stage} : ${RATING_LABEL[d.shown].toLowerCase()}`).join(', ')}.`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full text-fg">
      <g aria-hidden="true" fontSize="9" fill="currentColor">
        {profile && (
          <>
            <text x={left - 4} y={y(profile.maxEle) + 3} textAnchor="end">
              {Math.round(profile.maxEle)} m
            </text>
            <text x={left - 4} y={y(profile.minEle) + 3} textAnchor="end">
              {Math.round(profile.minEle)} m
            </text>
            <line x1={left} x2={W - PAD_RIGHT} y1={y(profile.minEle)} y2={y(profile.minEle)} stroke="currentColor" strokeOpacity="0.25" />
            {days.flatMap((d) =>
              d.spans
                .filter((s) => s.level >= 2)
                .map((s, i) => <rect key={`${d.stage}-${i}`} x={x(s.startM)} y={ELE_TOP} width={Math.max(2.5, x(s.endM) - x(s.startM))} height={ELE_H} fill={LEVEL_COLOR[s.level]} fillOpacity="0.2" />),
            )}
            {days.map((d) => (
              <line key={d.stage} x1={x(d.startM)} x2={x(d.startM)} y1={ELE_TOP} y2={eleBottom} stroke="currentColor" strokeOpacity="0.2" strokeDasharray="2 3" />
            ))}
            {stages.map((stage) => {
              const own = profile.samples.filter((s) => s.stage === stage);
              const line = own.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.x).toFixed(1)} ${y(s.ele).toFixed(1)}`).join(' ');
              const area = `${line} L${x(own[own.length - 1].x).toFixed(1)} ${y(profile.minEle).toFixed(1)} L${x(own[0].x).toFixed(1)} ${y(profile.minEle).toFixed(1)} Z`;
              return (
                <g key={stage}>
                  <path d={area} fill={dayColor(stage)} fillOpacity="0.22" />
                  <path d={line} fill="none" stroke={dayColor(stage)} strokeWidth="2" strokeLinejoin="round" />
                </g>
              );
            })}
          </>
        )}
        {days.map((d) => {
          const width = Math.max(2, x(d.endM) - x(d.startM) - 1);
          const text = width >= 66 ? `J${d.stage} · ${RATING_LABEL[d.shown]}` : width >= 20 ? `J${d.stage}` : '';
          return (
            <g key={d.stage}>
              <rect x={x(d.startM) + 0.5} y={bandY} width={width} height={BAND_H} rx="3" fill={RATING_STYLE[d.shown]} />
              {text && (
                <text x={x(d.startM) + 0.5 + width / 2} y={bandY + BAND_H / 2 + 3} textAnchor="middle" fill="#ffffff" fontWeight="600">
                  {text}
                </text>
              )}
            </g>
          );
        })}
        <rect x={left} y={spanY} width={W - left - PAD_RIGHT} height={SPAN_H} rx="2" fill="currentColor" fillOpacity="0.1" />
        {days.flatMap((d) => d.spans.map((s, i) => <rect key={`${d.stage}-${i}`} x={x(s.startM)} y={spanY} width={Math.max(2.5, x(s.endM) - x(s.startM))} height={SPAN_H} rx="1" fill={LEVEL_COLOR[s.level]} />))}
      </g>
    </svg>
  );
}

// « Pente × 3 (1,2 km), Gué × 1 » : les passages difficiles d'un jour par nature.
function passagesText(day: DifficultyDay): string {
  if (day.spans.length === 0) return 'Aucun passage difficile relevé.';
  const byKind = new Map<string, { count: number; lengthM: number }>();
  for (const span of day.spans) {
    const label = KIND_INFO[span.kind].label;
    const entry = byKind.get(label) ?? { count: 0, lengthM: 0 };
    byKind.set(label, { count: entry.count + 1, lengthM: entry.lengthM + (span.endM - span.startM) });
  }
  return [...byKind.entries()].map(([label, { count, lengthM }]) => `${label} × ${count}${lengthM >= 50 ? ` (${formatDistance(lengthM)})` : ''}`).join(', ');
}

// Difficulté du voyage jour par jour : sur le profil d'altitude (ou seule sans altitudes), puis en clair pour chaque jour.
export function TripDifficulty({ plan }: { plan: TripPlan }) {
  const feedback = useCalibrationStore((s) => s.feedback);
  const profile = useMemo(() => tripProfile(plan), [plan]);
  const days = useMemo<Shown[]>(() => tripDifficulty(plan).map((d) => ({ ...d, shown: applyShift(d.rating, shiftFor(feedback, d.activity).shift) })), [plan, feedback]);
  if (days.length === 0) return null;

  return (
    <Block title={profile ? 'Profil d’altitude et difficulté' : 'Difficulté jour par jour'}>
      <Chart profile={profile} days={days} />
      <ul aria-label="Légende des passages difficiles" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {([1, 2, 3] as const).map((level) => (
          <li key={level} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: LEVEL_COLOR[level] }} />
            {LEVEL_TEXT[level]}
          </li>
        ))}
      </ul>
      <ul aria-label="Difficulté par jour" className="space-y-1.5">
        {days.map((day) => (
          <li key={day.stage} className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2">
            <span aria-hidden="true" className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: dayColor(day.stage) }} />
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-medium">Jour {day.stage}</span>
                <RatingBadge rating={day.rating} activity={day.activity} />
              </span>
              <span className="block text-xs text-muted">{passagesText(day)}</span>
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}
