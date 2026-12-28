import { Flag, MapPin, TriangleAlert } from 'lucide-react';
import { TURN_ICONS } from '@/features/navigation/NavBanner';
import { slopeBandIndex, slopeColor } from '@/features/routes/slope';
import { SURFACE_LABEL } from '@/features/routing/surfaces';
import { formatDistance, formatElevation } from '@/lib/format';
import { PLACE_LABEL } from './places';
import { useFlyoverStore } from './flyoverStore';

const CARD = 'pointer-events-auto flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 shadow-lg ring-1';
const CHIP = 'rounded-full bg-surface/95 px-3 py-1 text-xs font-semibold shadow ring-1 ring-line tabular-nums';

const slopeText = (pct: number) => `${pct > 0.5 ? '+' : pct < -0.5 ? '−' : ''}${Math.round(Math.abs(pct))} %`;
const ahead = (m: number) => (m <= 5 ? 'ici' : `dans ${formatDistance(m)}`);

// Ce que l'on voit du trajet à l'endroit survolé : localité (en pancarte), pente, altitude, voie, prochaine direction, prochain passage difficile et point d'intérêt.
export function FlyoverHud() {
  const hud = useFlyoverStore((s) => s.hud);
  const places = useFlyoverStore((s) => s.places);
  const elevation = useFlyoverStore((s) => s.elevation);
  if (!hud) return null;

  const { place, direction, alert, poi } = hud;
  const DirectionIcon = direction?.stop.kind === 'turn' ? TURN_ICONS[direction.stop.turn ?? 'straight'] : Flag;
  const slopeInk = hud.slopePct !== null && slopeBandIndex(hud.slopePct) >= 4 ? '#ffffff' : '#111827';

  return (
    <section aria-label="Informations du trajet" className="pointer-events-auto w-full space-y-1.5">
      {place ? (
        <div className="rounded-2xl bg-white px-3 py-1.5 text-[#111827] shadow-lg ring-2 ring-[#111827]">
          <div className="text-[11px] font-semibold tracking-wide uppercase opacity-70">
            {PLACE_LABEL[place.stop.placeClass!]} · {place.inside ? 'vous traversez' : ahead(place.distanceM)}
          </div>
          <div className="truncate text-lg leading-6 font-bold">{place.stop.label}</div>
        </div>
      ) : places !== 'ready' ? (
        <p className={`${CHIP} w-fit font-medium text-muted`}>{places === 'loading' ? 'Recherche des localités…' : 'Localités indisponibles (connexion requise)'}</p>
      ) : null}

      <div className="flex flex-wrap gap-1">
        {hud.slopePct !== null ? (
          <span className={CHIP} style={{ background: slopeColor(hud.slopePct), color: slopeInk }}>
            Pente {slopeText(hud.slopePct)}
          </span>
        ) : (
          elevation === 'loading' && <span className={`${CHIP} font-medium text-muted`}>Pentes…</span>
        )}
        {hud.eleM !== null && <span className={CHIP}>{formatElevation(hud.eleM)}</span>}
        {hud.surface && <span className={CHIP}>{SURFACE_LABEL[hud.surface]}</span>}
        <span className={CHIP}>{formatDistance(hud.remainingM)} restants</span>
      </div>

      {direction && (
        <div className={`${CARD} bg-surface/95 text-fg ring-line`}>
          <DirectionIcon className="size-6 shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{direction.stop.label}</span>
          <span className="shrink-0 text-sm tabular-nums text-muted">{ahead(direction.distanceM)}</span>
        </div>
      )}

      {alert && (
        <div className={`${CARD} ${alert.stop.level === 3 ? 'bg-[#fca5a5]' : 'bg-[#fde68a]'} text-[#111827] ring-line`}>
          <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{alert.stop.label}</span>
          <span className="shrink-0 text-sm tabular-nums">{alert.distanceM <= 0 ? 'ici' : ahead(alert.distanceM)}</span>
        </div>
      )}

      {poi && (
        <div className={`${CARD} bg-surface/95 text-fg ring-line`}>
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full text-xs text-white" style={{ background: poi.stop.color ?? '#64748b' }}>
            {poi.stop.glyph ?? <MapPin className="size-3.5" />}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{poi.stop.label}</span>
          <span className="shrink-0 text-sm tabular-nums text-muted">{ahead(poi.distanceM)}</span>
        </div>
      )}
    </section>
  );
}
