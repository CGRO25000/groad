import { CloudDownload, CloudUpload, Copy, Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { t } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { pullBackup, pushBackup, removeRemote } from './syncActions';
import { generateCode, normalizeCode } from './syncCrypto';
import { useSyncStore } from './syncStore';

const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base uppercase outline-none placeholder:normal-case placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';

// Synchronisation entre appareils : la sauvegarde est chiffrée ici avec une clé tirée d'un code ; le service ne garde que des octets illisibles.
export function SyncSection() {
  const code = useSyncStore((s) => s.code);
  const lastPushAt = useSyncStore((s) => s.lastPushAt);
  const lastPullAt = useSyncStore((s) => s.lastPullAt);
  const [busy, setBusy] = useState<'push' | 'pull' | 'remove' | null>(null);
  const [shown, setShown] = useState(false);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const toast = useToastStore.getState().push;
  const setCode = useSyncStore.getState().setCode;

  const run = async (kind: 'push' | 'pull' | 'remove', work: () => Promise<string | null>, success: string) => {
    setBusy(kind);
    setMessage(null);
    const problem = await work();
    setBusy(null);
    setMessage(problem ? { kind: 'error', text: problem } : { kind: 'ok', text: success });
  };

  const useDraft = () => {
    const normalized = normalizeCode(draft);
    if (!normalized) return setMessage({ kind: 'error', text: t('Code invalide : 20 caractères (lettres et chiffres), par groupes de 5.') });
    setCode(normalized);
    setDraft('');
    setMessage(null);
  };

  return (
    <PanelSection title={t('Synchronisation entre appareils')}>
      <p className="mb-3 text-sm text-muted">
        {t("Retrouvez vos parcours, traces, voyages, véhicules et réglages sur un autre appareil. La sauvegarde est chiffrée sur cet appareil (AES-256) avant l'envoi : le service ne peut pas la lire. Les photos n'en font pas partie ; pour elles, utilisez le fichier de sauvegarde.")}
      </p>

      {!code ? (
        <div className="space-y-3">
          <button type="button" onClick={() => setCode(generateCode())} className={`${BUTTON} w-full`}>
            <KeyRound className="size-4" aria-hidden="true" />
            {t('Créer un code de synchronisation')}
          </button>
          <div className="flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">{t("Code d'un autre appareil")}</span>
              <input type="text" value={draft} placeholder={t("Code d'un autre appareil")} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && useDraft()} className={FIELD} />
            </label>
            <button type="button" disabled={draft.trim() === ''} onClick={useDraft} className={`${BUTTON} shrink-0`}>
              {t('Utiliser')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="text-xs text-muted">{t('Votre code (à saisir sur l’autre appareil)')}</p>
            <div className="mt-1 flex items-center gap-2">
              <p className="min-w-0 flex-1 font-mono text-base tracking-wider break-all">
                {shown ? code : code.replace(/[A-Z0-9]/g, '•')}
              </p>
              <button type="button" aria-label={shown ? t('Masquer le code') : t('Afficher le code')} onClick={() => setShown((v) => !v)} className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface focus-visible:outline-2 focus-visible:outline-accent">
                {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
              <button
                type="button"
                aria-label={t('Copier le code')}
                onClick={() => {
                  void navigator.clipboard.writeText(code).then(
                    () => toast({ kind: 'success', message: t('Code copié.') }),
                    () => toast({ kind: 'error', message: t('Copie impossible.') }),
                  );
                }}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Copy className="size-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">{t('Gardez ce code : sans lui, la sauvegarde ne peut pas être déchiffrée, par personne.')}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy !== null} onClick={() => void run('push', () => pushBackup(code), t('Sauvegarde envoyée.'))} className={BUTTON}>
              <CloudUpload className="size-4" aria-hidden="true" />
              {busy === 'push' ? t('Envoi…') : t('Envoyer')}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void run('pull', () => pullBackup(code), t('Sauvegarde récupérée : confirmez la restauration.'))} className={BUTTON}>
              <CloudDownload className="size-4" aria-hidden="true" />
              {busy === 'pull' ? t('Récupération…') : t('Récupérer')}
            </button>
          </div>
          <p className="text-xs text-muted">
            {lastPushAt ? t('Dernier envoi : {date}.', { date: formatDate(lastPushAt) }) : t('Aucun envoi depuis cet appareil.')}
            {lastPullAt ? ` ${t('Dernière récupération : {date}.', { date: formatDate(lastPullAt) })}` : ''}
          </p>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              if (!window.confirm(t('Effacer la sauvegarde du service et oublier ce code ?'))) return;
              void run('remove', () => removeRemote(code), t('Sauvegarde effacée du service.')).then(() => setCode(null));
            }}
            className={`${BUTTON} w-full text-danger`}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {t('Effacer du service et oublier le code')}
          </button>
        </div>
      )}
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl bg-surface-2 px-3 py-2 text-sm ${message.kind === 'error' ? 'text-danger' : ''}`}>
          {message.text}
        </p>
      )}
    </PanelSection>
  );
}
