import { Focus, Layers, Maximize2, Minimize2, RotateCw, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { DueState } from '@/features/stats/maintenance';
import type { BodyKind } from '../catalog';
import { PART_LABEL, type PartId } from '../manual/types';
import { buildVehicle, disposeObject } from './buildVehicle';
import { hotspotsFor } from './hotspots';
import { createStage, type Stage } from './stage';

export type PartMark = DueState | 'none';

interface Props {
  kind: BodyKind;
  color: string;
  // Organes à repérer sur le modèle, avec l'état de leur entretien.
  marks: Partial<Record<PartId, PartMark>>;
  selected: PartId | null;
  onSelect: (part: PartId) => void;
  // Retour à la vue d'ensemble : l'organe choisi est désélectionné.
  onClear?: () => void;
}

const MARK_LABEL: Record<PartMark, string> = { none: '', ok: ' : en ordre', soon: ' : bientôt', overdue: ' : à faire' };
const MARK_DOT: Record<PartMark, string> = { none: 'bg-muted', ok: 'bg-emerald-500', soon: 'bg-accent', overdue: 'bg-danger' };

const BACKDROP =
  'radial-gradient(120% 100% at 50% 24%, color-mix(in srgb, var(--c-accent) 9%, var(--c-surface-2)) 0%, var(--c-surface-2) 52%, color-mix(in srgb, var(--c-surface) 82%, #000) 100%)';

interface ToolProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  pressed?: boolean;
}

function ToolButton({ label, icon: Icon, onClick, pressed }: ToolProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`grid size-11 place-items-center rounded-full shadow-md ring-1 ring-line transition-colors focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${pressed ? 'bg-accent text-accent-fg' : 'bg-surface/85 text-fg'}`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}

// Vue 3D du véhicule : rendu de studio (reflets, ombre douce), rotation automatique, vue technique, et des repères
// qui désignent les organes à entretenir. On la fait pivoter au doigt ou à la souris ; choisir un organe y amène la caméra.
export default function Vehicle3D({ kind, color, marks, selected, onSelect, onClear }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const markerRefs = useRef(new Map<PartId, HTMLButtonElement>());
  const positionsRef = useRef(new Map<PartId, THREE.Vector3>());
  const [failed, setFailed] = useState(false);
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [auto, setAuto] = useState(!reduceMotion);
  const [xray, setXray] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const latest = useRef({ auto, xray, selected });
  latest.current = { auto, xray, selected };

  const spots = hotspotsFor(kind);
  const parts = (Object.keys(marks) as PartId[]).filter((part) => spots[part]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const model = buildVehicle(kind, color);
    const positions = new Map<PartId, THREE.Vector3>();
    for (const [part, position] of Object.entries(hotspotsFor(kind)) as [PartId, readonly [number, number, number]][]) positions.set(part, new THREE.Vector3(position[0], position[1], position[2]));
    positionsRef.current = positions;

    const projected = new THREE.Vector3();
    const placeMarkers = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const { clientWidth: width, clientHeight: height } = host;
      for (const [part, element] of markerRefs.current) {
        const position = positions.get(part);
        if (!position) continue;
        projected.copy(position).project(stage.camera);
        const x = ((projected.x + 1) / 2) * width;
        const y = ((1 - projected.y) / 2) * height;
        element.style.visibility = projected.z < 1 && projected.z > -1 ? 'visible' : 'hidden';
        element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        // Repères du côté opposé à la caméra : estompés (ils restent accessibles par la liste).
        element.dataset.far = String(Math.abs(position.z) > 0.04 && position.z * stage.camera.position.z < 0);
        element.dataset.flip = String(x > width * 0.62);
      }
    };

    let stage: Stage;
    try {
      stage = createStage({ host, model, reduceMotion, onFrame: placeMarkers });
    } catch {
      disposeObject(model);
      setFailed(true);
      return;
    }
    stageRef.current = stage;
    stage.setXray(latest.current.xray);
    stage.setAutoRotate(latest.current.auto);
    const initial = latest.current.selected ? positions.get(latest.current.selected) : undefined;
    if (initial) stage.focusOn(initial);

    return () => {
      stageRef.current = null;
      stage.dispose();
      disposeObject(model);
    };
    // Le modèle se reconstruit seulement quand le gabarit ou la couleur changent ; les repères suivent via marks.
  }, [kind, color, reduceMotion]);

  useEffect(() => {
    stageRef.current?.setAutoRotate(auto);
  }, [auto]);

  useEffect(() => {
    stageRef.current?.setXray(xray);
  }, [xray]);

  // Choisir un organe amène la caméra dessus ; le désélectionner revient à la vue d'ensemble.
  useEffect(() => {
    const point = selected ? positionsRef.current.get(selected) : undefined;
    stageRef.current?.focusOn(point ?? null);
  }, [selected]);

  // Nouveaux repères : repositionnés au prochain rendu.
  useEffect(() => {
    stageRef.current?.requestRender();
  }, [parts.join(',')]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === hostRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void hostRef.current?.requestFullscreen().catch(() => undefined);
  };

  const resetView = () => {
    if (selected && onClear) onClear();
    else stageRef.current?.focusOn(null);
  };

  if (failed) {
    return (
      <p role="status" className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">
        La vue 3D n’est pas disponible sur cet appareil (WebGL absent ou désactivé). La liste des organes ci-dessous donne les mêmes informations.
      </p>
    );
  }

  return (
    <div ref={hostRef} data-testid="vehicle-3d" style={{ background: BACKDROP }} className="relative h-80 w-full overflow-hidden rounded-3xl ring-1 ring-line md:h-96">
      {parts.map((part) => {
        const mark = marks[part] ?? 'none';
        const isSelected = selected === part;
        const urgent = mark === 'overdue' || mark === 'soon';
        return (
          <button
            key={part}
            type="button"
            ref={(element) => {
              if (element) markerRefs.current.set(part, element);
              else markerRefs.current.delete(part);
            }}
            aria-label={`${PART_LABEL[part]}${MARK_LABEL[mark]}`}
            aria-pressed={isSelected}
            title={PART_LABEL[part]}
            onClick={() => {
              if (isSelected) stageRef.current?.focusOn(positionsRef.current.get(part) ?? null);
              onSelect(part);
            }}
            style={{ visibility: 'hidden' }}
            data-far="false"
            data-flip="false"
            className={`group absolute top-0 left-0 grid size-9 place-items-center rounded-full transition-opacity focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none data-[far=true]:opacity-45 ${isSelected ? 'z-10' : ''}`}
          >
            {urgent && <span aria-hidden="true" className={`absolute size-6 animate-ping rounded-full opacity-50 motion-reduce:animate-none ${MARK_DOT[mark]}`} />}
            <span className={`relative block rounded-full shadow-md ring-2 ring-white/90 transition-all motion-reduce:transition-none ${MARK_DOT[mark]} ${isSelected ? 'size-4' : 'size-3 group-hover:size-3.5'}`} />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-full ml-1.5 rounded-full bg-fg px-2.5 py-1 text-xs font-medium whitespace-nowrap text-surface shadow-lg transition-opacity group-data-[flip=true]:right-full group-data-[flip=true]:left-auto group-data-[flip=true]:mr-1.5 group-data-[flip=true]:ml-0 motion-reduce:transition-none ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}
            >
              {PART_LABEL[part]}
            </span>
          </button>
        );
      })}
      <div role="toolbar" aria-label="Commandes de la vue 3D" className="absolute top-2 right-2 z-20 flex flex-col gap-1.5">
        <ToolButton label="Rotation automatique" icon={RotateCw} pressed={auto} onClick={() => setAuto((value) => !value)} />
        <ToolButton label="Vue technique (transparence)" icon={Layers} pressed={xray} onClick={() => setXray((value) => !value)} />
        <ToolButton label="Vue d’ensemble" icon={Focus} onClick={resetView} />
        {canFullscreen && <ToolButton label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'} icon={fullscreen ? Minimize2 : Maximize2} onClick={toggleFullscreen} />}
      </div>
    </div>
  );
}
