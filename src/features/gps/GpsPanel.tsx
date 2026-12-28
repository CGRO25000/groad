import { ChevronDown, X } from 'lucide-react';
import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cardinal } from '@/lib/geo';
import { formatClock, formatDistance, formatElevation, formatSpeedKmh, formatTripKm } from '@/lib/format';
import { MIN_RETURN_M } from '@/features/breadcrumb/breadcrumb';
import { useBreadcrumbStore } from '@/features/breadcrumb/breadcrumbStore';
import { startReturnToStart } from '@/features/breadcrumb/returnToStart';
import { stopGps } from './gpsService';
import { ShareButton } from '@/features/share/ShareButton';
import { useGpsStore, type GpsStatus } from './gpsStore';

const STATUS: Record<'searching' | 'active' | 'lost', { label: string; dot: string }> = {
  searching: { label: 'Recherche du signal GPS…', dot: 'bg-accent animate-pulse' },
  active: { label: 'Signal GPS', dot: 'bg-emerald-400' },
  lost: { label: 'Signal GPS perdu', dot: 'bg-danger animate-pulse' },
};

const isRunning = (s: GpsStatus): s is keyof typeof STATUS => s === 'searching' || s === 'active' || s === 'lost';

function Metric({ label, value, unit, large }: { label: string; value: string; unit?: string; large?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={`font-semibold tabular-nums break-words ${large ? 'text-2xl leading-7' : 'text-base leading-6'}`}>
        {value}
        {unit && <span className="ml-0.5 text-[11px] font-medium text-muted">{unit}</span>}
      </div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function GpsPanelBody({ status, compactOnMobile }: { status: keyof typeof STATUS; compactOnMobile: boolean }) {
  const fix = useGpsStore((s) => s.fix);
  const speed = useGpsStore((s) => s.speed);
  const heading = useGpsStore((s) => s.heading);
  const tripDistance = useGpsStore((s) => s.tripDistance);
  const tripStartedAt = useGpsStore((s) => s.tripStartedAt);
  const trailM = useBreadcrumbStore((s) => s.lengthM);

  const [now, setNow] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const dash = '—';
  const stale = status === 'lost';

  return (
    <section
      aria-label="Données GPS"
      className={`pointer-events-auto rounded-3xl bg-surface/95 px-3 shadow-lg ring-1 ring-line ${compactOnMobile && !expanded ? 'w-auto py-0' : 'w-full pt-2 pb-2.5'}`}
    >
      <div className={`${compactOnMobile && !expanded ? '' : 'mb-1'} flex items-center justify-between gap-2`}>
        {compactOnMobile && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="flex min-h-11 items-center gap-2 text-xs text-muted focus-visible:outline-2 focus-visible:outline-accent">
            <span className={`size-2 shrink-0 rounded-full ${STATUS[status].dot}`} aria-hidden="true" />
            <span>{STATUS[status].label}</span>
            {compactOnMobile && !expanded && speed !== null && speed >= 1 && <span className="font-semibold text-fg tabular-nums">{formatSpeedKmh(speed)} km/h</span>}
            <ChevronDown className={`size-4 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
            <span className="sr-only">{expanded ? 'Réduire les données GPS' : 'Afficher les données GPS'}</span>
          </button>
        )}
        <span className={`${compactOnMobile ? 'hidden' : 'flex'} min-w-0 items-center gap-2 text-xs text-muted`}>
          <span className={`size-2 shrink-0 rounded-full ${STATUS[status].dot}`} aria-hidden="true" />
          <span className="truncate">{STATUS[status].label}</span>
        </span>
        <span className={`${compactOnMobile && !expanded ? 'hidden' : 'flex'} -mt-1 -mr-1 shrink-0 items-center`}>
          <ShareButton />
          <button
            type="button"
            aria-label="Arrêter le GPS"
            title="Arrêter le GPS"
            onClick={stopGps}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" />
          </button>
        </span>
      </div>
      <div className={`${compactOnMobile && !expanded ? 'hidden' : 'grid'} grid-cols-3 gap-x-2 gap-y-1.5 ${stale ? 'opacity-60' : ''}`}>
        <Metric large label="Vitesse" value={speed === null ? dash : formatSpeedKmh(speed)} unit="km/h" />
        <Metric label="Altitude" value={fix?.altitude == null ? dash : formatElevation(fix.altitude)} />
        <Metric label="Distance" value={formatTripKm(tripDistance)} unit="km" />
        <Metric label="Cap" value={heading === null ? dash : `${Math.round(heading)}° ${cardinal(heading)}`} />
        <Metric label="Précision" value={fix ? `±${Math.round(fix.accuracy)} m` : dash} />
        <Metric label="Temps" value={tripStartedAt === null ? dash : formatClock((now - tripStartedAt) / 1000)} />
      </div>
      {trailM >= MIN_RETURN_M && (
        <button
          type="button"
          onClick={() => void startReturnToStart()}
          className={`${compactOnMobile && !expanded ? 'hidden' : 'flex'} mt-2 min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent`}
        >
          <Undo2 className="size-4" aria-hidden="true" />
          Retour au départ ({formatDistance(trailM)})
        </button>
      )}
    </section>
  );
}

export function GpsPanel({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  const status = useGpsStore((s) => s.status);
  return isRunning(status) ? <GpsPanelBody status={status} compactOnMobile={compactOnMobile} /> : null;
}
