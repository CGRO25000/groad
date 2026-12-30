import { BarChart3, Car, CircleHelp, CloudDownload, Crosshair, Gauge, MapPinPlus, MessageSquarePlus, Radio, Ruler, ShieldAlert, Undo2, type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { useUiStore, type PanelId } from '@/app/uiStore';
import { Panel } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { MIN_RETURN_M } from '@/features/breadcrumb/breadcrumb';
import { useBreadcrumbStore } from '@/features/breadcrumb/breadcrumbStore';
import { startReturnToStart } from '@/features/breadcrumb/returnToStart';
import { useMarksStore } from '@/features/marks/marksStore';
import { markHere } from '@/features/marks/quickMark';
import { useMeasureStore } from '@/features/measure/measureStore';
import { usePoiStore } from '@/features/poi/poiStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { openTilt } from '@/features/tilt/tiltStore';
import { formatDistance } from '@/lib/format';
import { t } from '@/i18n/i18n';

interface TileProps {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

function Tile({ icon: Icon, title, description, onClick, disabled }: TileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-24 flex-col items-start gap-1 rounded-2xl bg-surface-2 p-3 text-left transition-colors hover:bg-line/40 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
    >
      <Icon className="size-6 text-accent" aria-hidden="true" />
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-muted">{description}</span>
    </button>
  );
}

const open = (panel: PanelId) => useUiStore.getState().togglePanel(panel);

function startMeasure() {
  const reason = useEditorStore.getState().active
    ? "Fermez d'abord l'édition du parcours."
    : usePoiStore.getState().placingFor !== null || (useQuickNavStore.getState().active && useQuickNavStore.getState().picking)
      ? 'Terminez d’abord le choix du point sur la carte.'
      : null;
  if (reason) {
    useToastStore.getState().push({ kind: 'info', message: reason });
    return;
  }
  useUiStore.getState().closePanel();
  useMeasureStore.getState().start();
}

// Outils de terrain : repère, coordonnées, retour au départ, mesure, inclinomètre, statistiques, garage, suivi en direct, aide et suggestions.
export default function ToolsPanel() {
  const lengthM = useBreadcrumbStore((s) => s.lengthM);
  const marks = useMarksStore((s) => s.marks.length);
  const canReturn = lengthM >= MIN_RETURN_M;

  return (
    <Panel title={t('Outils')} peek>
      <div className="grid grid-cols-2 gap-2">
        <Tile
          icon={MapPinPlus}
          title={t('Marquer ici')}
          description={marks > 0 ? `Pose un repère à votre position (${marks} posé${marks > 1 ? 's' : ''}).` : 'Pose un repère à votre position : danger, passage, source…'}
          onClick={() => {
            useUiStore.getState().closePanel();
            markHere();
          }}
        />
        <Tile icon={Crosshair} title={t('Coordonnées')} description={t('WGS84, LV95, Lambert-93, plus code. Copie et recherche.')} onClick={() => open('coords')} />
        <Tile
          icon={Undo2}
          title={t('Retour au départ')}
          description={canReturn ? `Revenir par le chemin parcouru (${formatDistance(lengthM)}).` : `Disponible après ${MIN_RETURN_M} m parcourus avec le GPS actif.`}
          disabled={!canReturn}
          onClick={() => {
            useUiStore.getState().closePanel();
            void startReturnToStart();
          }}
        />
        <Tile icon={Ruler} title={t('Mesurer')} description={t('Distance, cap et dénivelé entre des points de la carte.')} onClick={startMeasure} />
        <Tile
          icon={Gauge}
          title={t('Inclinomètre')}
          description={t('Pente, dévers et cap avec les capteurs du téléphone.')}
          onClick={() => {
            useUiStore.getState().closePanel();
            void openTilt();
          }}
        />
        <Tile icon={BarChart3} title={t('Statistiques')} description={t('Kilomètres, heures, dénivelé et rappels d\'entretien.')} onClick={() => open('stats')} />
        <Tile icon={CloudDownload} title={t('Cartes hors ligne')} description={t('Télécharger une zone : navigation et itinéraires sans Internet.')} onClick={() => open('offline')} />
        <Tile icon={Car} title={t('Garage')} description={t('Mes véhicules : vue 3D, manuel d\'entretien, rappels.')} onClick={() => open('garage')} />
        <Tile icon={Radio} title={t('Suivi en direct')} description={t('Un lien pour que vos proches voient votre position en direct.')} onClick={() => open('live')} />
        <Tile icon={ShieldAlert} title={t('Sécurité')} description={t('Détection de chute, minuterie de retour, contact d\'urgence.')} onClick={() => open('safety')} />
        <Tile icon={CircleHelp} title={t('Aide')} description={t('Guide d\'utilisation : parcours, navigation, hors ligne, dépannage.')} onClick={() => open('help')} />
        <Tile icon={MessageSquarePlus} title={t('Suggestions')} description={t('Proposez une amélioration ou signalez un problème.')} onClick={() => open('feedback')} />
      </div>
    </Panel>
  );
}
