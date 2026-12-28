import { Flag, MapPin, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { RatingBadge } from '@/features/analysis/EventList';
import { Switch } from '@/components/Switch';
import { TURN_ICONS } from '@/features/navigation/NavBanner';
import { ElevationProfile } from '@/features/routes/ElevationProfile';
import { formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { goToStop, setSlopeLine } from './flyoverController';
import { type Stop, type StopKind } from './flyoverStops';
import { useFlyoverStore } from './flyoverStore';

// Les jalons se filtrent par thème : localités, directions (nombreuses, donc masquées au départ), passages à surveiller, points d'intérêt.
const THEMES = [
  { id: 'place', label: 'Localités', kinds: ['place'] },
  { id: 'alert', label: 'Passages', kinds: ['alert'] },
  { id: 'poi', label: 'Intérêts', kinds: ['poi'] },
  { id: 'turn', label: 'Directions', kinds: ['turn', 'step'] },
] as const satisfies readonly { id: string; label: string; kinds: readonly StopKind[] }[];

type ThemeId = (typeof THEMES)[number]['id'];

const MAX_ROWS = 300;
const km = (m: number) => formatDistance(m);

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-sm leading-5 font-semibold tabular-nums">{children}</div>
      <div className="text-[10px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function StopIcon({ stop }: { stop: Stop }) {
  if (stop.kind === 'place') return <MapPin className="size-4 shrink-0" aria-hidden="true" />;
  if (stop.kind === 'turn') {
    const Icon = TURN_ICONS[stop.turn ?? 'straight'];
    return <Icon className="size-4 shrink-0" aria-hidden="true" />;
  }
  if (stop.kind === 'step') return <Flag className="size-4 shrink-0" aria-hidden="true" />;
  if (stop.kind === 'alert') return <TriangleAlert className={`size-4 shrink-0 ${stop.level === 3 ? 'text-danger' : 'text-[#ca8a04]'}`} aria-hidden="true" />;
  return (
    <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-full text-[9px] text-white" style={{ background: stop.color ?? '#64748b' }}>
      {stop.glyph ?? '•'}
    </span>
  );
}

// Tout le trajet en un coup d'œil : chiffres clés, profil d'altitude avec la position, pentes, puis les jalons (un toucher y mène).
export function FlyoverDetails() {
  const summary = useFlyoverStore((s) => s.summary);
  const series = useFlyoverStore((s) => s.series);
  const stops = useFlyoverStore((s) => s.stops);
  const progress = useFlyoverStore((s) => s.progress);
  const totalM = useFlyoverStore((s) => s.totalM);
  const places = useFlyoverStore((s) => s.places);
  const elevation = useFlyoverStore((s) => s.elevation);
  const slopeLine = useFlyoverStore((s) => s.slopeLine);
  const [shown, setShown] = useState<ReadonlySet<ThemeId>>(() => new Set<ThemeId>(['place', 'alert', 'poi']));

  const counts = useMemo(() => {
    const out = { place: 0, alert: 0, poi: 0, turn: 0 } satisfies Record<ThemeId, number>;
    for (const stop of stops) {
      if (stop.kind === 'place') out.place++;
      else if (stop.kind === 'alert') out.alert++;
      else if (stop.kind === 'poi') out.poi++;
      else if (stop.kind === 'turn') out.turn++;
    }
    return out;
  }, [stops]);

  const kinds = useMemo(() => new Set<StopKind>(THEMES.filter((t) => shown.has(t.id)).flatMap((t) => [...t.kinds])), [shown]);
  const rows = useMemo(() => stops.filter((s) => kinds.has(s.kind)), [stops, kinds]);

  const toggle = (id: ThemeId) =>
    setShown((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="max-h-[min(52dvh,26rem)] space-y-3 overflow-y-auto overscroll-contain rounded-2xl bg-surface-2 p-3">
      {summary && (
        <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
          <Fact label="Distance">{km(summary.distanceM)}</Fact>
          <Fact label="Durée ≈">{summary.durationS === null ? '—' : formatDuration(summary.durationS)}</Fact>
          <Fact label="Difficulté">{summary.rating ? <RatingBadge rating={summary.rating} activity={summary.activity ?? undefined} /> : '—'}</Fact>
          <Fact label="Dénivelé +">{summary.ascentM === null ? '—' : formatElevation(summary.ascentM)}</Fact>
          <Fact label="Dénivelé −">{summary.descentM === null ? '—' : formatElevation(summary.descentM)}</Fact>
          <Fact label="Sans carburant">{summary.fuelGapM === null ? 'non noté' : `max. ${km(summary.fuelGapM)}`}</Fact>
        </div>
      )}

      {series ? (
        <ElevationProfile dist={series.dist} ele={series.ele} coords={series.coords} position={progress * totalM} />
      ) : (
        <p className="rounded-xl bg-surface px-3 py-2 text-xs text-muted">{elevation === 'unavailable' ? 'Profil et pentes indisponibles (connexion requise).' : 'Calcul des altitudes et des pentes…'}</p>
      )}

      <Switch checked={slopeLine} onChange={setSlopeLine} label="Tracé coloré selon la pente" description="Sur la carte : vert, jaune, orange, rouge puis violet à mesure que la montée se raidit." />

      <div role="group" aria-label="Jalons à afficher" className="flex flex-wrap gap-1.5">
        {THEMES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={shown.has(id)}
            onClick={() => toggle(id)}
            className={`min-h-11 rounded-full px-3 text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-accent ${shown.has(id) ? 'bg-accent text-accent-fg' : 'bg-surface'}`}
          >
            {label} · {id === 'place' && places === 'loading' ? '…' : counts[id]}
          </button>
        ))}
      </div>

      {places === 'unavailable' && shown.has('place') && <p className="text-xs text-muted">Les noms de localités se lisent sur le réseau : indisponibles pour l'instant.</p>}

      {rows.length > 0 ? (
        <ul aria-label="Jalons du trajet" className="space-y-1">
          {rows.slice(0, MAX_ROWS).map((stop) => (
            <li key={stop.id}>
              <button
                type="button"
                onClick={() => goToStop(stop)}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl bg-surface px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent"
              >
                <StopIcon stop={stop} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{stop.label}</span>
                  {stop.detail && <span className="block truncate text-xs text-muted">{stop.detail}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted tabular-nums">{km(stop.distanceM)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">Aucun jalon de ce type sur le trajet.</p>
      )}
      {rows.length > MAX_ROWS && <p className="text-xs text-muted">Seuls les {MAX_ROWS} premiers jalons sont listés : filtrez par thème.</p>}
    </div>
  );
}
