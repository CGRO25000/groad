import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Eraser,
  MapPinPlus,
  Redo2,
  Repeat,
  Save,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSheetHeight } from '@/app/useSheetHeight';
import { SheetHandle } from '@/components/SheetHandle';
import { RATING_LABEL } from '@/features/analysis/types';
import { applyShift } from '@/features/calibration/calibration';
import { useRatingShift } from '@/features/calibration/useCalibration';
import { fetchElevations } from '@/features/elevation/terrarium';
import { EditorPois } from '@/features/poi/EditorPois';
import { useLayersStore } from '@/features/map/layersStore';
import { startRoutingController } from '@/features/routing/controller';
import { terrainShare } from '@/features/routing/path';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { ElevationProfile } from './ElevationProfile';
import { useEditorAnalysis } from './DifficultyReport';
import { useEditorStore } from './editorStore';
import { chooseStepM, densify, pathLengthM } from './geometry';
import { saveEditorRoute } from './routeActions';
import { RouteSettings } from './RouteSettings';
import { computeStats, smooth } from './stats';

const PROFILE_DELAY_MS = 500;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-base leading-5 font-semibold tabular-nums break-words">{value}</div>
      <div className="text-[11px] tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function Tool({
  label,
  icon: Icon,
  onClick,
  disabled,
  pressed,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`flex min-h-[calc(var(--btn)*0.95)] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 max-md:[@media(max-height:700px)]:min-h-11 ${
        pressed ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg hover:ring-1 hover:ring-line'
      }`}
    >
      <Icon className="size-5" aria-hidden="true" />
      <span className="max-w-full truncate px-0.5 max-md:[@media(max-height:700px)]:sr-only">{label}</span>
    </button>
  );
}

export default function RouteEditorPanel() {
  const ref = useRef<HTMLElement>(null);
  useSheetHeight(ref);
  useEffect(() => startRoutingController(), []);

  const name = useEditorStore((s) => s.name);
  const activity = useEditorStore((s) => s.activity);
  const ratingShift = useRatingShift(activity);
  const points = useEditorStore((s) => s.points);
  const closed = useEditorStore((s) => s.closed);
  const pendingEnd = useEditorStore((s) => s.pendingEnd);
  const path = useEditorStore((s) => s.path);
  const selected = useEditorStore((s) => s.selected);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const dirty = useEditorStore((s) => s.dirty);
  const profile = useEditorStore((s) => s.profile);
  const editing = useEditorStore((s) => s.routeId !== null);
  const consent = useSettingsStore((s) => s.routingConsent);
  const tapAdds = useSettingsStore((s) => s.tapAddsPoints);
  const setTapAdds = useSettingsStore((s) => s.setTapAddsPoints);
  const restrictedShown = useLayersStore((s) => s.overlays.restricted);
  const store = useEditorStore.getState;

  // Sur mobile, le détail (profil, altitudes) est replié pour laisser la carte visible pendant le tracé.
  const [expanded, setExpanded] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const [saving, setSaving] = useState(false);
  // Réduit à la barre d'outils et à l'enregistrement (mobile) : la carte reste libre pour modifier le tracé à la main.
  const [minimized, setMinimized] = useState(false);
  const aiming = useEditorStore((s) => s.aiming);

  // Le viseur sert à viser sur la carte : sur téléphone la feuille se réduit pour la laisser libre.
  useEffect(() => {
    if (aiming && !window.matchMedia('(min-width: 768px)').matches) setMinimized(true);
  }, [aiming]);

  const signature = path.signature;

  // Les altitudes sont relues une fois le tracé définitif, avec un délai pour ne pas solliciter le réseau à chaque point.
  useEffect(() => {
    const { profile: current, setProfile } = store();
    if (path.coords.length < 2) {
      if (current.status !== 'idle') setProfile({ status: 'idle', signature: '', stepM: 0, ele: [] });
      return;
    }
    if (path.pending > 0) return;
    if ((current.status === 'ready' || current.status === 'unavailable') && current.signature === signature) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const stepM = chooseStepM(pathLengthM(path.coords));
      setProfile({ ...store().profile, status: 'loading' });
      try {
        const ele = await fetchElevations(densify(path.coords, stepM).coords, controller.signal);
        setProfile({ status: 'ready', signature, stepM, ele });
      } catch {
        if (!controller.signal.aborted) setProfile({ status: 'unavailable', signature, stepM, ele: [] });
      }
    }, PROFILE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [signature, path, store]);

  const profileValid = profile.status === 'ready' && profile.signature === signature;
  const unavailable = profile.status === 'unavailable' && profile.signature === signature;
  const ele = profileValid ? profile.ele : null;
  const stats = useMemo(() => computeStats(path.coords, activity, ele), [path.coords, activity, ele]);
  const dense = useMemo(() => (ele ? densify(path.coords, profile.stepM) : null), [ele, path.coords, profile.stepM]);
  const smoothed = useMemo(() => (ele ? smooth(ele) : null), [ele]);
  const hasRoute = points.length >= 2;
  const awaitingConsent = !consent && hasRoute;
  const computing = hasRoute && !awaitingConsent && !profileValid && !unavailable;
  const share = terrainShare(path.split);
  const { analysis, routed } = useEditorAnalysis();

  const requestClose = () => {
    if (dirty && points.length > 0 && !window.confirm('Abandonner les modifications de ce parcours ?')) return;
    store().close();
  };

  const save = async () => {
    setSaving(true);
    await saveEditorRoute();
    setSaving(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store().redo();
        else store().undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store().redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && store().selected !== null) {
        e.preventDefault();
        store().removePoint(store().selected!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  const dash = '—';
  const elevationStat = (v: number | null) => (v === null ? (computing ? '…' : dash) : formatElevation(v));

  return (
    <section
      ref={ref}
      aria-label="Édition du parcours"
      className="animate-sheet fixed inset-x-0 bottom-0 z-30 flex max-h-[50dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line max-md:[@media(max-height:700px)]:max-h-[60dvh] md:inset-x-auto md:top-[calc(var(--safe-top)+var(--btn)+1.5rem)] md:bottom-auto md:left-4 md:max-h-[calc(100dvh-var(--safe-top)-var(--btn)-6rem)] md:w-96 md:rounded-3xl"
    >
      <SheetHandle collapsed={minimized} onToggle={() => setMinimized((v) => !v)} what="le menu du parcours" />
      <header className="flex items-center gap-2 px-4 pb-2 max-md:pt-0 md:pt-3">
        <input
          type="text"
          value={name}
          onChange={(e) => store().setName(e.target.value)}
          placeholder={editing ? 'Nom du parcours' : 'Nouveau parcours'}
          aria-label="Nom du parcours"
          maxLength={80}
          className="min-h-11 min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
        />
        <button
          type="button"
          aria-label={expanded ? 'Réduire le panneau' : 'Développer le panneau'}
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className={`grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent ${minimized ? 'max-md:hidden' : ''}`}
        >
          {expanded ? <ChevronDown className="size-5" /> : <ChevronUp className="size-5" />}
        </button>
        <button
          type="button"
          aria-label="Fermer sans enregistrer"
          onClick={requestClose}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" />
        </button>
      </header>

      {/* Chiffres clés toujours visibles, même feuille réduite : on les garde sous les yeux pendant que l'on modifie le tracé. */}
      <div aria-label="Résumé du parcours" role="group" className="kb-hide grid shrink-0 grid-cols-4 gap-x-3 px-4 pb-2">
        <Stat label="Distance" value={formatDistance(stats.distanceM)} />
        <Stat label="Dénivelé +" value={elevationStat(stats.ascentM)} />
        <Stat label="Durée ≈" value={hasRoute ? formatDuration(stats.durationS) : dash} />
        {routed ? (
          <Stat label="Difficulté" value={RATING_LABEL[applyShift(analysis.rating, ratingShift)]} />
        ) : (
          share !== null && <Stat label="Terrain" value={`${Math.round(share * 100)} %`} />
        )}
      </div>

      <div className={`min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-2 ${minimized ? 'max-md:hidden' : ''}`}>
        <RouteSettings />

        <EditorPois />

        <div className="space-y-1">
          <button
            type="button"
            aria-pressed={tapAdds}
            onClick={() => setTapAdds(!tapAdds)}
            className={`flex min-h-11 w-full items-center gap-2 rounded-2xl px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
              tapAdds ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
            }`}
          >
            <MapPinPlus className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-left">Poser des points en touchant la carte</span>
            <span className="shrink-0 text-xs">{tapAdds ? 'Activé' : 'Désactivé'}</span>
          </button>
          <button
            type="button"
            aria-pressed={restrictedShown}
            onClick={() => useLayersStore.getState().showRestricted(!restrictedShown, activity === 'vtt' ? 'bike' : activity === 'rando' ? 'foot' : 'motor')}
            className={`flex min-h-11 w-full items-center gap-2 rounded-2xl px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
              restrictedShown ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
            }`}
          >
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-left">Voir les accès restreints sur la carte</span>
            <span className="shrink-0 text-xs">{restrictedShown ? 'Affichés' : 'Masqués'}</span>
          </button>
        </div>

        {(expanded || (routed && share !== null)) && (
          <div className="grid grid-cols-4 gap-x-3 gap-y-2">
            {routed && share !== null && <Stat label="Terrain" value={`${Math.round(share * 100)} %`} />}
            {expanded && (
              <>
                <Stat label="Dénivelé −" value={elevationStat(stats.descentM)} />
                <Stat label="Alt. min" value={elevationStat(stats.minEleM)} />
                <Stat label="Alt. max" value={elevationStat(stats.maxEleM)} />
              </>
            )}
          </div>
        )}

        {expanded && hasRoute && (
          dense && smoothed ? (
            <ElevationProfile dist={dense.dist} ele={smoothed} coords={dense.coords} />
          ) : (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
              {unavailable ? 'Altitudes indisponibles (connexion requise).' : 'Calcul des altitudes…'}
            </p>
          )
        )}
      </div>

      <footer className="kb-hide shrink-0 space-y-2 px-4 pt-1 pb-[calc(var(--safe-bottom)+0.75rem)]">
        <div className="flex gap-1.5">
          <Tool label="Annuler" icon={Undo2} disabled={!canUndo} onClick={() => store().undo()} />
          <Tool label="Rétablir" icon={Redo2} disabled={!canRedo} onClick={() => store().redo()} />
          <Tool
            label="Suppr."
            icon={Trash2}
            disabled={selected === null}
            onClick={() => store().removePoint(selected!)}
          />
          <Tool label="Inverser" icon={ArrowLeftRight} disabled={points.length < 2} onClick={() => store().reverse()} />
          <Tool
            label="Boucler"
            icon={Repeat}
            pressed={closed}
            disabled={points.length < 3}
            onClick={() => store().toggleClosed()}
          />
          <Tool label="Effacer" icon={Eraser} disabled={points.length === 0 && !pendingEnd} onClick={() => store().clear()} />
        </div>

        <button
          type="button"
          onClick={save}
          disabled={!hasRoute || saving || computing || awaitingConsent}
          className="flex min-h-[calc(var(--btn)*0.95)] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-base font-semibold text-accent-fg transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
        >
          <Save className="size-5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {awaitingConsent
              ? "Autorisez le calcul d'itinéraire pour enregistrer"
              : computing
                ? 'Calcul en cours…'
                : editing
                  ? 'Enregistrer les modifications'
                  : 'Enregistrer le parcours'}
          </span>
        </button>
      </footer>
    </section>
  );
}
