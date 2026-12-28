import { Circle, Pause, Play, Square, Trash2, Undo2, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useNow } from '@/app/useNow';
import { useSheetHeight } from '@/app/useSheetHeight';
import { SheetHandle } from '@/components/SheetHandle';
import { MIN_RETURN_M } from '@/features/breadcrumb/breadcrumb';
import { startReturnToStart } from '@/features/breadcrumb/returnToStart';
import { useGpsHelpStore } from '@/features/gps/gpsHelpStore';
import { useGpsStore, type GpsStatus } from '@/features/gps/gpsStore';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITY_ORDER } from '@/features/routes/types';
import { ShareButton } from '@/features/share/ShareButton';
import { formatClock, formatElevation, formatSpeedKmh, formatTripKm } from '@/lib/format';
import {
  defaultTrackName,
  discardRecording,
  finishRecording,
  pauseRecording,
  resumeRecording,
  startRecording,
} from './recorder';
import { elapsedMs, useRecorderStore } from './recorderStore';

const GPS_NOTE: Partial<Record<GpsStatus, string>> = {
  off: 'GPS éteint : touchez « Démarrer » pour l’activer.',
  searching: 'Recherche du signal GPS…',
  lost: 'Signal GPS perdu : la trace reprendra au retour du signal.',
  denied: 'Localisation refusée : autorisez-la dans les réglages du navigateur.',
  unavailable: 'Localisation indisponible sur cet appareil ou ce navigateur.',
};

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-2xl leading-7 font-semibold tabular-nums">
        {value}
        {unit && <span className="ml-0.5 text-xs font-medium text-muted">{unit}</span>}
      </div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function Button({
  children,
  onClick,
  tone = 'plain',
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  tone?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
}) {
  const style =
    tone === 'primary'
      ? 'bg-accent text-accent-fg'
      : tone === 'danger'
        ? 'bg-surface-2 text-danger'
        : 'bg-surface-2 text-fg';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[calc(var(--btn)*0.95)] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-base font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 ${style}`}
    >
      {children}
    </button>
  );
}

function Live() {
  const status = useRecorderStore((s) => s.status);
  const distanceM = useRecorderStore((s) => s.distanceM);
  const count = useRecorderStore((s) => s.count);
  const activeMs = useRecorderStore((s) => s.activeMs);
  const activeSince = useRecorderStore((s) => s.activeSince);
  const speed = useGpsStore((s) => s.speed);
  const fix = useGpsStore((s) => s.fix);
  const gps = useGpsStore((s) => s.status);
  const now = useNow();

  const dash = '—';
  const paused = status === 'paused';
  const note = paused ? 'En pause : aucune position n’est enregistrée.' : GPS_NOTE[gps];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-x-2 gap-y-2 md:grid-cols-2">
        <Metric label="Distance" value={formatTripKm(distanceM)} unit="km" />
        <Metric label="Temps" value={formatClock(elapsedMs({ activeMs, activeSince }, now) / 1000)} />
        <Metric label="Vitesse" value={!paused && speed !== null ? formatSpeedKmh(speed) : dash} unit="km/h" />
        <Metric label="Altitude" value={fix?.altitude == null ? dash : formatElevation(fix.altitude)} />
      </div>
      <p className="text-xs text-muted" role="status">
        {note ?? `Signal GPS · ±${fix ? Math.round(fix.accuracy) : '—'} m · ${count} points`}
      </p>
    </div>
  );
}

function Finish({ onBack }: { onBack: () => void }) {
  const startedAt = useRecorderStore((s) => s.startedAt);
  const count = useRecorderStore((s) => s.count);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const ok = await finishRecording(name);
    if (!ok) setSaving(false);
  };

  return (
    <div className="space-y-3">
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={defaultTrackName(startedAt ?? Date.now())}
        aria-label="Nom de la trace"
        maxLength={80}
        className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
      />
      {count < 2 && <p className="text-sm text-danger">Trace trop courte : continuez à rouler ou abandonnez-la.</p>}
      <div className="flex gap-2">
        <Button onClick={onBack}>Continuer</Button>
        <Button tone="primary" onClick={() => void save()} disabled={saving || count < 2}>
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

export default function RecordingPanel() {
  const ref = useRef<HTMLElement>(null);
  useSheetHeight(ref);

  const status = useRecorderStore((s) => s.status);
  const activity = useRecorderStore((s) => s.activity);
  const setActivity = useRecorderStore((s) => s.setActivity);
  const gps = useGpsStore((s) => s.status);
  const [finishing, setFinishing] = useState(false);
  const recordedM = useRecorderStore((s) => s.distanceM);
  const [minimized, setMinimized] = useState(false);

  const ready = status === 'ready';
  const paused = status === 'paused';

  const abandon = () => {
    if (window.confirm('Abandonner cet enregistrement ? La trace sera perdue.')) discardRecording();
  };

  return (
    <section
      ref={ref}
      aria-label="Enregistrement du parcours"
      className="animate-sheet fixed inset-x-0 bottom-0 z-30 flex max-h-[56dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-[calc(var(--safe-top)+var(--btn)+1.5rem)] md:bottom-auto md:left-4 md:w-96 md:rounded-3xl"
    >
      <SheetHandle collapsed={minimized} onToggle={() => setMinimized((v) => !v)} what="le panneau d'enregistrement" />
      <header className="flex items-center justify-between gap-2 px-4 pb-2 max-md:pt-0 md:pt-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Circle
            className={`size-3 fill-current ${ready ? 'text-muted' : paused ? 'text-accent' : 'animate-pulse text-danger'}`}
            aria-hidden="true"
          />
          {ready ? 'Enregistrer un parcours' : paused ? 'Enregistrement en pause' : 'Enregistrement en cours'}
        </h2>
        {ready ? (
          <button
            type="button"
            aria-label="Fermer"
            onClick={() => useRecorderStore.getState().cancel()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-5" />
          </button>
        ) : (
          <ShareButton large />
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--safe-bottom)+0.75rem)]">
        {ready ? (
          <>
            <div role="radiogroup" aria-label="Véhicule" className="no-scrollbar flex gap-2 overflow-x-auto">
              {ACTIVITY_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={activity === id}
                  onClick={() => setActivity(id)}
                  className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                    activity === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
                  }`}
                >
                  {ACTIVITY_INFO[id].label}
                </button>
              ))}
            </div>
            {(gps === 'denied' || gps === 'unavailable') && (
              <div className="space-y-2">
                <p className="text-sm text-danger" role="alert">
                  {GPS_NOTE[gps]}
                </p>
                <button
                  type="button"
                  onClick={() => useGpsHelpStore.getState().show()}
                  className="min-h-11 w-full rounded-2xl bg-surface-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Comment l’autoriser
                </button>
              </div>
            )}
            <div className="flex">
              <Button tone="primary" onClick={startRecording}>
                <Circle className="size-4 fill-current" aria-hidden="true" />
                Démarrer l’enregistrement
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className={minimized ? 'max-md:hidden' : ''}>
              <Live />
            </div>
            {finishing ? (
              <Finish onBack={() => setFinishing(false)} />
            ) : (
              <>
                <div className="flex gap-2">
                  {paused ? (
                    <Button tone="primary" onClick={resumeRecording}>
                      <Play className="size-5" aria-hidden="true" />
                      Reprendre
                    </Button>
                  ) : (
                    <Button onClick={pauseRecording}>
                      <Pause className="size-5" aria-hidden="true" />
                      Pause
                    </Button>
                  )}
                  <Button
                    tone="primary"
                    onClick={() => {
                      // Pas de nouvelles positions pendant la saisie du nom.
                      pauseRecording();
                      setFinishing(true);
                    }}
                  >
                    <Square className="size-5 fill-current" aria-hidden="true" />
                    Terminer
                  </Button>
                </div>
                {recordedM >= MIN_RETURN_M && (
                  <button
                    type="button"
                    onClick={() => void startReturnToStart()}
                    className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${minimized ? 'max-md:hidden' : ''}`}
                  >
                    <Undo2 className="size-4" aria-hidden="true" />
                    Retour au départ par le même chemin
                  </button>
                )}
                <button
                  type="button"
                  onClick={abandon}
                  className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-medium text-danger focus-visible:outline-2 focus-visible:outline-accent ${minimized ? 'max-md:hidden' : ''}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Abandonner l’enregistrement
                </button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
