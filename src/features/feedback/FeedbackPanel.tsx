import { Copy, Mail, RefreshCw, Save, Send, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Panel, PanelSection } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { useToastStore } from '@/components/toastStore';
import { deleteWithUndo } from '@/components/undoDelete';
import { formatDate } from '@/lib/format';
import {
  CHANNEL,
  cleanContact,
  cleanMessage,
  CONTACT_MAX,
  FEEDBACK_EMAIL,
  FEEDBACK_KINDS,
  FEEDBACK_URL,
  formatSuggestion,
  hostOf,
  kindLabel,
  MESSAGE_MAX,
  mailtoUrl,
  subjectOf,
  techInfo,
  validateMessage,
  type Suggestion,
} from './feedback';
import { sendSuggestion } from './feedbackSend';
import { newSuggestionId, useFeedbackStore } from './feedbackStore';

const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
const SMALL = 'flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-surface px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';
const toast = (kind: 'success' | 'error' | 'info', message: string) => useToastStore.getState().push({ kind, message });

const techOf = (item: Suggestion) => (item.withTech ? techInfo() : null);

function channelNote(): string {
  if (CHANNEL === 'post') return `Le message est envoyé au service de suggestions (${hostOf(FEEDBACK_URL)}). Rien ne part avant que vous touchiez « Envoyer ».`;
  if (CHANNEL === 'mail') return `Le message s'ouvre dans votre messagerie, adressé à ${FEEDBACK_EMAIL} : vous le relisez et l'envoyez vous-même.`;
  return "Aucun service de réception n'est configuré sur cette installation : votre suggestion est gardée sur cet appareil. Copiez-la ou partagez-la pour la transmettre.";
}

function statusOf(item: Suggestion): string {
  if (item.sentAt !== null) return `${CHANNEL === 'mail' ? 'Ouverte par e-mail' : 'Envoyée'} le ${formatDate(item.sentAt)}`;
  return CHANNEL === 'post' ? 'Pas encore envoyée' : 'Gardée sur cet appareil';
}

async function deliver(item: Suggestion): Promise<boolean> {
  try {
    await sendSuggestion(item, techOf(item));
    useFeedbackStore.getState().markSent(item.id, Date.now());
    toast('success', 'Merci ! Votre suggestion est envoyée.');
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "L'envoi a échoué.";
    toast('error', `${reason} Elle reste sur cet appareil : vous pourrez la renvoyer.`);
    return false;
  }
}

function openMail(item: Suggestion) {
  useFeedbackStore.getState().markSent(item.id, Date.now());
  location.href = mailtoUrl(FEEDBACK_EMAIL, item, techOf(item));
}

function SuggestionItem({ item, sending, onSend }: { item: Suggestion; sending: boolean; onSend: (item: Suggestion) => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatSuggestion(item, techOf(item)));
      toast('success', 'Suggestion copiée.');
    } catch {
      toast('error', 'Copie impossible : sélectionnez le texte à la main.');
    }
  };
  const share = () => {
    void navigator.share({ title: subjectOf(item), text: formatSuggestion(item, techOf(item)) }).catch(() => {});
  };
  const remove = () =>
    void deleteWithUndo({
      label: 'Suggestion',
      remove: async () => {
        useFeedbackStore.getState().remove(item.id);
        return true;
      },
      restore: async () => {
        useFeedbackStore.getState().add(item);
        return true;
      },
    });

  return (
    <li className="space-y-2 rounded-2xl bg-surface-2 p-3">
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span className="font-semibold text-fg">{kindLabel(item.kind)}</span>
        <span className="tabular-nums">{statusOf(item)}</span>
      </div>
      <p className="line-clamp-4 text-sm whitespace-pre-wrap">{item.message}</p>
      <div className="flex flex-wrap gap-2">
        {CHANNEL === 'post' && item.sentAt === null && (
          <button type="button" disabled={sending} onClick={() => onSend(item)} className={SMALL}>
            {sending ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            {sending ? 'Envoi…' : 'Envoyer'}
          </button>
        )}
        {CHANNEL === 'mail' && (
          <button type="button" onClick={() => openMail(item)} className={SMALL}>
            <Mail className="size-4" aria-hidden="true" />
            E-mail
          </button>
        )}
        <button type="button" onClick={() => void copy()} className={SMALL}>
          <Copy className="size-4" aria-hidden="true" />
          Copier
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" onClick={share} className={SMALL}>
            <Share2 className="size-4" aria-hidden="true" />
            Partager
          </button>
        )}
        <button type="button" aria-label="Supprimer cette suggestion" title="Supprimer" onClick={remove} className={`${SMALL} ml-auto w-11 px-0`}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

// Boîte à idées : une suggestion ou un problème, gardé sur l'appareil puis transmis par le canal de cette installation (service, e-mail ou copie).
export default function FeedbackPanel() {
  const draft = useFeedbackStore((s) => s.draft);
  const items = useFeedbackStore((s) => s.items);
  const setDraft = useFeedbackStore((s) => s.setDraft);
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const send = async (item: Suggestion) => {
    setSendingId(item.id);
    await deliver(item);
    setSendingId(null);
  };

  const submit = async () => {
    const problem = validateMessage(draft.message);
    setError(problem);
    if (problem) return;
    const item: Suggestion = {
      id: newSuggestionId(),
      kind: draft.kind,
      message: cleanMessage(draft.message),
      contact: cleanContact(draft.contact),
      withTech: draft.withTech,
      createdAt: Date.now(),
      sentAt: null,
    };
    useFeedbackStore.getState().add(item);
    useFeedbackStore.getState().clearDraft();
    if (CHANNEL === 'post') await send(item);
    else if (CHANNEL === 'mail') openMail(item);
    else toast('success', 'Suggestion enregistrée sur cet appareil.');
  };

  const sending = sendingId !== null;
  return (
    <Panel title="Proposer une amélioration">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm text-muted">Une idée, une fonction qui manque, quelque chose qui ne marche pas ? Dites-le en quelques mots.</p>

        <div role="radiogroup" aria-label="Type de message" className="grid grid-cols-3 gap-2">
          {FEEDBACK_KINDS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={draft.kind === id}
              onClick={() => setDraft({ kind: id })}
              className={`min-h-11 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${draft.kind === id ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">Votre message</span>
          <textarea
            value={draft.message}
            maxLength={MESSAGE_MAX}
            rows={5}
            onChange={(event) => {
              setDraft({ message: event.target.value });
              if (error) setError(null);
            }}
            placeholder={draft.kind === 'problem' ? 'Ce que vous faisiez, ce qui s’est passé, ce que vous attendiez…' : 'Ce que vous aimeriez pouvoir faire, et pourquoi…'}
            aria-invalid={error !== null}
            className={`${FIELD} resize-y py-3`}
          />
          <span className="block text-right text-xs text-muted tabular-nums">
            {draft.message.length} / {MESSAGE_MAX}
          </span>
        </label>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">E-mail ou téléphone, pour vous répondre (facultatif)</span>
          <input
            type="text"
            value={draft.contact}
            maxLength={CONTACT_MAX}
            autoComplete="off"
            onChange={(event) => setDraft({ contact: event.target.value })}
            className={FIELD}
          />
        </label>

        <Switch
          checked={draft.withTech}
          onChange={(withTech) => setDraft({ withTech })}
          label="Joindre des informations techniques"
          description="Version de Groad, navigateur, taille d'écran, langue et connexion. Jamais votre position ni vos parcours."
        />

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={sending}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {CHANNEL === 'post' ? <Send className="size-5" aria-hidden="true" /> : CHANNEL === 'mail' ? <Mail className="size-5" aria-hidden="true" /> : <Save className="size-5" aria-hidden="true" />}
          {CHANNEL === 'post' ? (sending ? 'Envoi…' : 'Envoyer') : CHANNEL === 'mail' ? "Écrire l'e-mail" : 'Enregistrer sur cet appareil'}
        </button>
        <p className="text-xs text-muted">{channelNote()}</p>
      </form>

      {items.length > 0 && (
        <PanelSection title={`Mes suggestions (${items.length})`}>
          <ul aria-label="Mes suggestions" className="space-y-2">
            {items.map((item) => (
              <SuggestionItem key={item.id} item={item} sending={sendingId === item.id} onSend={(i) => void send(i)} />
            ))}
          </ul>
        </PanelSection>
      )}
    </Panel>
  );
}
