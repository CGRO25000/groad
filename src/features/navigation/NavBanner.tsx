import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Route as RouteIcon,
  TriangleAlert,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useGpsHelpStore } from '@/features/gps/gpsHelpStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { POI_INFO } from '@/features/poi/poi';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatDistance } from '@/lib/format';
import { nextImportant, useRoutePois } from './important';
import { dismissReroute, rerouteNow } from './navController';
import { useNavStore } from './navStore';
import type { Instruction, TurnKind } from './types';

const TURN_ICONS: Record<TurnKind, LucideIcon> = {
  'slight-left': ArrowUpLeft,
  left: CornerUpLeft,
  'sharp-left': CornerUpLeft,
  'slight-right': ArrowUpRight,
  right: CornerUpRight,
  'sharp-right': CornerUpRight,
  'u-turn': Undo2,
  straight: ArrowUp,
  'keep-left': ArrowUpLeft,
  'keep-right': ArrowUpRight,
  roundabout: RotateCw,
  'roundabout-left': RotateCcw,
  'exit-left': ArrowUpLeft,
  'exit-right': ArrowUpRight,
  beeline: ArrowUp,
};

export function instructionIcon(instruction: Instruction): LucideIcon {
  switch (instruction.kind) {
    case 'turn':
      return TURN_ICONS[instruction.turn ?? 'slight-right'];
    case 'surface':
      return RouteIcon;
    case 'via':
      return MapPin;
    case 'end':
      return Flag;
    default:
      return ArrowUp;
  }
}

const CARD = 'pointer-events-auto flex w-full items-center gap-3 rounded-3xl px-3 py-2.5 shadow-lg ring-1 backdrop-blur';

const CARD_BUTTON =
  'min-h-11 flex-1 rounded-2xl px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

// Proposition de recalcul quand on est sorti du parcours, ou état du recalcul en cours.
function RerouteCard() {
  const reroute = useNavStore((s) => s.reroute);
  if (reroute.status === 'idle' || reroute.status === 'dismissed') return null;

  if (reroute.status === 'computing') {
    return (
      <section aria-label="Recalcul" className={`${CARD} bg-surface/95 text-fg ring-line`} role="status">
        <RefreshCw className="size-5 shrink-0 animate-spin text-accent" aria-hidden="true" />
        <div className="text-sm font-medium">Recalcul de l'itinéraire…</div>
      </section>
    );
  }

  const failed = reroute.status === 'failed';
  return (
    <section aria-label="Recalcul" className={`${CARD} flex-col items-stretch bg-surface/95 text-fg ring-line`} role="alert">
      <div className={`text-sm ${failed ? 'text-danger' : 'font-medium'}`}>
        {failed ? reroute.message : "Recalculer l'itinéraire pour rejoindre le parcours ?"}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => void rerouteNow()} className={`${CARD_BUTTON} bg-accent text-accent-fg`}>
          {failed ? 'Réessayer' : 'Recalculer'}
        </button>
        <button type="button" onClick={dismissReroute} className={`${CARD_BUTTON} bg-surface-2 text-fg`}>
          Ignorer
        </button>
      </div>
    </section>
  );
}

// Prochain point important du parcours : passage difficile ou réglementé, ou point d'intérêt posé près du tracé.
function ImportantChip() {
  const attention = useNavStore((s) => s.attention);
  const distance = useNavStore((s) => s.progress?.distanceM ?? 0);
  const warnings = useSettingsStore((s) => s.navWarnings);
  const pois = useRoutePois();
  const next = nextImportant(warnings ? attention : [], pois, distance);
  if (!next) return null;
  const isPoi = next.kind === 'poi';
  return (
    <section
      aria-label="Point important"
      className={`${CARD} ${isPoi ? 'bg-surface/95 text-fg' : 'bg-[#fde68a] text-[#111827]'} ring-line`}
      role="status"
    >
      {isPoi ? (
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full text-base text-white" style={{ background: POI_INFO[next.poi.kind].color }}>
          {POI_INFO[next.poi.kind].glyph}
        </span>
      ) : (
        <TriangleAlert className="size-6 shrink-0" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 truncate text-base font-semibold">{next.label}</div>
      <div className="shrink-0 text-base font-bold tabular-nums">{formatDistance(next.distanceM)}</div>
    </section>
  );
}

// Bandeau du haut : prochaine indication, ou écart au parcours.
export function NavBanner() {
  const status = useNavStore((s) => s.status);
  const progress = useNavStore((s) => s.progress);
  const instructions = useNavStore((s) => s.instructions);
  const path = useNavStore((s) => s.path);
  const nextIndex = useNavStore((s) => s.nextIndex);
  const offRoute = useNavStore((s) => s.offRoute);
  const gps = useGpsStore((s) => s.status);
  const heading = useGpsStore((s) => s.heading);
  const follow = useGpsStore((s) => s.follow);

  if (status === 'idle') return null;

  if (status === 'arrived') {
    return (
      <section aria-label="Navigation" className={`${CARD} bg-accent text-accent-fg ring-line`} role="status">
        <Flag className="size-9 shrink-0" aria-hidden="true" />
        <div className="text-xl font-semibold">Vous êtes arrivé</div>
      </section>
    );
  }

  if (!progress) {
    const blocked = gps === 'denied' || gps === 'unavailable';
    const text = blocked ? 'Localisation indisponible : impossible de suivre le parcours.' : 'Recherche de votre position…';
    return (
      <section aria-label="Navigation" className={`${CARD} flex-col items-stretch bg-surface/95 text-fg ring-line`} role={blocked ? 'alert' : 'status'}>
        <div className="flex items-center gap-3">
          <Navigation className={`size-8 shrink-0 text-accent ${gps === 'searching' ? 'animate-pulse' : ''}`} aria-hidden="true" />
          <div className="text-base font-medium">{text}</div>
        </div>
        {blocked && (
          <button
            type="button"
            onClick={() => useGpsHelpStore.getState().show()}
            className="min-h-11 rounded-2xl bg-accent px-3 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Comment l’autoriser
          </button>
        )}
      </section>
    );
  }

  if (offRoute) {
    // Flèche vers le point le plus proche du tracé, dans le repère de l'écran : le haut de la carte est le cap en mode « cap devant », le nord sinon.
    const up = follow === 'heading' && heading !== null ? heading : 0;
    const rotation = progress.bearingToRoute - up;
    return (
      <>
        <section aria-label="Navigation" className={`${CARD} bg-danger text-white ring-line`} role="alert">
          <ArrowUp className="size-10 shrink-0" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xl leading-6 font-semibold">Hors parcours</div>
            <div className="text-sm opacity-90">À {formatDistance(progress.offRouteM)} du tracé · la flèche indique où le rejoindre</div>
          </div>
        </section>
        <RerouteCard />
      </>
    );
  }

  const next = instructions[nextIndex];
  if (!next) return null;
  const Icon = instructionIcon(next);
  const ahead = Math.max(0, next.distanceM - progress.distanceM);
  const simplified = !path?.fallbackRanges || path.fallbackRanges.length > 0;

  return (
    <>
      <section aria-label="Prochaine étape" className={`${CARD} bg-surface/95 text-fg ring-line`}>
        <Icon className="size-10 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="text-2xl leading-7 font-bold tabular-nums">{formatDistance(ahead)}</div>
          <div className="line-clamp-2 text-base leading-5 font-medium">{next.text}</div>
          {simplified && <div className="mt-1 text-xs text-muted">Guidage simplifié sur ce tracé</div>}
        </div>
      </section>
      <ImportantChip />
    </>
  );
}
