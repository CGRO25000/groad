import { ChevronDown, MessageSquarePlus, Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { Panel, PanelSection } from '@/components/Panel';
import { openQuickNav } from '@/features/quicknav/quickNav';
import { openRecorder } from '@/features/recording/recorder';
import { startNewRoute } from '@/features/routes/routeActions';
import { HELP_TOPICS, searchTopics, type HelpTarget, type HelpTopic } from './helpTopics';

// Avec peu de résultats, on les déplie : la réponse est là sans toucher.
const AUTO_OPEN_MAX = 3;

function openTarget(target: HelpTarget) {
  const ui = useUiStore.getState();
  ui.closePanel();
  if (target === 'quicknav') openQuickNav();
  else if (target === 'create') startNewRoute();
  else if (target === 'record') openRecorder();
  else ui.togglePanel(target);
}

function Topic({ topic, open, onToggle }: { topic: HelpTopic; open: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <li className="rounded-2xl bg-surface-2">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{topic.title}</span>
            <span className="block text-xs text-muted">{topic.summary}</span>
          </span>
          <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      {open && (
        <div id={id} className="space-y-3 px-4 pb-4 text-sm">
          {topic.steps && (
            <ol className="list-decimal space-y-1.5 pl-5">
              {topic.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {topic.tips?.map((tip) => (
            <p key={tip} className="rounded-xl bg-surface px-3 py-2 text-xs text-muted">
              <strong className="font-semibold text-fg">À savoir : </strong>
              {tip}
            </p>
          ))}
          {topic.action && (
            <button
              type="button"
              onClick={() => openTarget(topic.action!.target)}
              className="min-h-11 w-full rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {topic.action.label}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// Guide d'utilisation : sujets dépliables, recherche tolérante aux accents, et accès direct à l'écran décrit.
export default function HelpPanel() {
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const results = useMemo(() => searchTopics(HELP_TOPICS, query), [query]);
  const searching = query.trim() !== '';
  const autoOpen = searching && results.length <= AUTO_OPEN_MAX;

  const toggle = (id: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <Panel title="Aide" peek>
      <label className="relative block">
        <span className="sr-only">Rechercher dans l'aide</span>
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher : itinéraire, hors ligne, GPS…"
          autoComplete="off"
          className="min-h-11 w-full rounded-2xl bg-surface-2 pr-4 pl-10 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
        />
      </label>

      {results.length > 0 ? (
        <ul aria-label="Sujets d'aide" className="space-y-2">
          {results.map((topic) => (
            <Topic key={topic.id} topic={topic} open={autoOpen || opened.has(topic.id)} onToggle={() => toggle(topic.id)} />
          ))}
        </ul>
      ) : (
        <p role="status" className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
          Aucun sujet ne correspond à « {query.trim()} ». Essayez un autre mot, ou proposez-nous ce qui manque ci-dessous.
        </p>
      )}

      <PanelSection title="Une question sans réponse ?">
        <button
          type="button"
          onClick={() => useUiStore.getState().togglePanel('feedback')}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <MessageSquarePlus className="size-4" aria-hidden="true" />
          Proposer une amélioration ou signaler un problème
        </button>
      </PanelSection>
    </Panel>
  );
}
