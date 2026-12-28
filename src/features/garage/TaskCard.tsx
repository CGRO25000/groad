import { Check, ChevronDown, Eye, EyeOff } from 'lucide-react';
import type { DueState } from '@/features/stats/maintenance';
import type { ItemView } from '@/features/stats/maintenanceView';
import { describeStatus, usageLabel } from '@/features/stats/maintenanceView';
import { intervalLabel } from './manual';
import { DIFFICULTY_LABEL, PART_LABEL, type ManualTask } from './manual/types';

const STATE_TEXT: Record<DueState, string> = { ok: 'text-fg', soon: 'text-accent', overdue: 'text-danger' };
const STATE_BAR: Record<DueState, string> = { ok: 'bg-emerald-500', soon: 'bg-accent', overdue: 'bg-danger' };
const STATE_LABEL: Record<DueState, string> = { ok: 'En ordre', soon: 'Bientôt', overdue: 'À faire' };

const ACTION =
  'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

interface Props {
  task: ManualTask;
  expanded: boolean;
  onToggle: () => void;
  // Rappel suivi pour cette tâche, s'il existe.
  view?: ItemView;
  canFollow: boolean;
  onFollow: () => void;
  onDone: () => void;
  onUnfollow: () => void;
}

// Fiche d'une tâche du manuel : fréquence, état du rappel, instructions simplifiées.
export function TaskCard({ task, expanded, onToggle, view, canFollow, onFollow, onDone, onUnfollow }: Props) {
  const panelId = `task-${task.id}`;
  return (
    <li className="rounded-2xl bg-surface-2">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words">{task.name}</span>
          <span className="block text-xs text-muted">
            {PART_LABEL[task.part]} · {intervalLabel(task)}
          </span>
        </span>
        {view && <span className={`shrink-0 text-xs font-semibold ${STATE_TEXT[view.status.state]}`}>{STATE_LABEL[view.status.state]}</span>}
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {expanded && (
        <div id={panelId} className="space-y-3 px-3 pb-3 text-sm">
          <p>{task.summary}</p>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            <span>{DIFFICULTY_LABEL[task.difficulty]}</span>
            <span>{task.source === 'constructeur' ? 'Fréquence du constructeur' : 'Fréquence indicative'}</span>
          </p>
          {task.intervalNote && <p className="rounded-xl bg-surface p-2 text-xs">{task.intervalNote}</p>}

          <div>
            <p className="mb-1 font-semibold">Instructions</p>
            <ol className="list-decimal space-y-1 pl-5">
              {task.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          {task.supplies && task.supplies.length > 0 && (
            <div>
              <p className="mb-1 font-semibold">À prévoir</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {task.supplies.map((supply) => (
                  <li key={supply}>{supply}</li>
                ))}
              </ul>
            </div>
          )}

          {task.warnings && task.warnings.length > 0 && (
            <div role="note" className="space-y-1 rounded-xl bg-danger/10 p-2 text-xs ring-1 ring-danger/30">
              {task.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}

          {view ? (
            <div className="space-y-2 rounded-xl bg-surface p-2.5">
              <div role="progressbar" aria-label={`Usure : ${task.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(view.status.ratio * 100)} className="h-2 overflow-hidden rounded-full bg-line">
                <div className={`h-full rounded-full ${STATE_BAR[view.status.state]}`} style={{ width: `${Math.max(3, Math.round(view.status.ratio * 100))}%` }} />
              </div>
              <p className="text-xs text-muted">
                {usageLabel(view.item, view.status)} · {describeStatus(view.status)}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={onDone} className={ACTION}>
                  <Check className="size-4" aria-hidden="true" />
                  Fait aujourd’hui
                </button>
                <button type="button" onClick={onUnfollow} className={ACTION}>
                  <EyeOff className="size-4" aria-hidden="true" />
                  Ne plus suivre
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={onFollow} disabled={!canFollow} className={`${ACTION} w-full flex-none`}>
              <Eye className="size-4" aria-hidden="true" />
              {canFollow ? 'Me le rappeler' : 'Limite de rappels atteinte'}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
