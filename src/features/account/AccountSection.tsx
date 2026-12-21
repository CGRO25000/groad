import { KeyRound, Lock, LogOut, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { busyReason } from '@/app/modes';
import { PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { AccountError, MIN_PASSWORD_CHARS, activeProfile, cleanName, endSession, removeProfile, updateProfile, type Profile } from './accounts';
import { Avatar } from './Avatar';
import { createLock, verifyLock } from './password';
import { DANGER, FIELD, SECONDARY } from './ui';

type Mode = 'idle' | 'rename' | 'set' | 'change' | 'unlock' | 'delete';

const BUTTON = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

function blocker(): string | null {
  return busyReason('editor') ?? busyReason('recording') ? "Terminez d'abord l'édition, l'enregistrement ou la navigation en cours." : null;
}

function Field({ id, label, type = 'text', value, onChange, autoComplete, error }: { id: string; label: string; type?: string; value: string; onChange: (v: string) => void; autoComplete?: string; error?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} aria-invalid={error} maxLength={type === 'text' ? 40 : 200} className={FIELD} />
    </div>
  );
}

// Compte du profil : nom, verrou par mot de passe, changement de profil et suppression.
export function AccountSection() {
  const [profile, setProfile] = useState<Profile | null>(() => activeProfile(localStorage));
  const [mode, setMode] = useState<Mode>('idle');
  const [name, setName] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToastStore.getState().push;

  if (!profile) return null;

  const open = (to: Mode) => {
    setMode(to);
    setError(null);
    setCurrent('');
    setNext('');
    setName(profile.name);
  };
  const close = () => open('idle');

  const guard = (): boolean => {
    const reason = blocker();
    if (reason) setError(reason);
    return reason === null;
  };

  const signOut = () => {
    if (!guard()) return;
    endSession(localStorage);
    location.reload();
  };

  const remove = () => {
    if (!guard()) return;
    removeProfile(localStorage, profile.id);
    location.reload();
  };

  const save = (patch: Parameters<typeof updateProfile>[2], message: string) => {
    const updated = updateProfile(localStorage, profile.id, patch);
    if (updated) setProfile(updated);
    toast({ kind: 'success', message });
    close();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    try {
      if (mode === 'rename') {
        if (!cleanName(name)) return setError('Indiquez un nom.');
        save({ name }, 'Nom enregistré.');
        return;
      }
      setBusy(true);
      if (profile.lock && !(await verifyLock(current, profile.lock))) return setError('Mot de passe actuel incorrect.');
      if (mode === 'unlock') {
        save({ lock: null }, 'Verrou retiré.');
        return;
      }
      if (next.length < MIN_PASSWORD_CHARS) return setError(`Le nouveau mot de passe doit compter au moins ${MIN_PASSWORD_CHARS} caractères.`);
      save({ lock: await createLock(next) }, mode === 'set' ? 'Profil verrouillé.' : 'Mot de passe modifié.');
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Action impossible.');
    } finally {
      setBusy(false);
    }
  };

  const form = mode === 'rename' || mode === 'set' || mode === 'change' || mode === 'unlock';

  return (
    <PanelSection title="Compte">
      <div className="flex items-center gap-3">
        <Avatar name={profile.name} picture={profile.picture} size={52} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{profile.name}</p>
          <p className="truncate text-sm text-muted">{profile.provider === 'google' ? `Google${profile.email ? ` · ${profile.email}` : ''}` : 'Profil local sur cet appareil'}</p>
        </div>
        {profile.lock && <Lock className="size-5 shrink-0 text-muted" aria-label="Profil verrouillé" />}
      </div>

      {form && (
        <form onSubmit={(e) => void submit(e)} noValidate className="mt-3 space-y-3 rounded-2xl bg-surface-2 p-3">
          {mode === 'rename' && <Field id="account-name" label="Votre nom" value={name} onChange={setName} autoComplete="nickname" error={error !== null} />}
          {(mode === 'change' || mode === 'unlock') && <Field id="account-current" label="Mot de passe actuel" type="password" value={current} onChange={setCurrent} autoComplete="current-password" error={error !== null} />}
          {(mode === 'set' || mode === 'change') && (
            <Field id="account-new" label={`Nouveau mot de passe (${MIN_PASSWORD_CHARS} caractères minimum)`} type="password" value={next} onChange={setNext} autoComplete="new-password" error={error !== null} />
          )}
          {mode === 'set' && <p className="text-sm text-muted">Il n'existe aucun moyen de le récupérer. Les données de l'appareil ne sont pas chiffrées pour autant.</p>}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={close} className={`${SECONDARY} min-h-11 text-sm`}>
              Annuler
            </button>
            <button type="submit" disabled={busy} className="min-h-11 w-full rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60">
              {mode === 'unlock' ? 'Retirer le verrou' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {mode === 'delete' && (
        <div role="alertdialog" aria-label="Supprimer ce profil" className="mt-3 space-y-3 rounded-2xl bg-surface-2 p-3">
          <p className="text-sm">
            Tous les parcours, traces, photos, véhicules et réglages de <strong>{profile.name}</strong> seront effacés de cet appareil. Faites d'abord une sauvegarde (section « Sauvegarde » plus bas) : cette action est définitive.
          </p>
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={close} className={`${SECONDARY} min-h-11 text-sm`}>
              Annuler
            </button>
            <button type="button" onClick={remove} className={`${DANGER} min-h-11 text-sm`}>
              Supprimer définitivement
            </button>
          </div>
        </div>
      )}

      {mode === 'idle' && (
        <div className="mt-3 space-y-2">
          <button type="button" onClick={() => open('rename')} className={`${BUTTON} flex items-center justify-center gap-2`}>
            <Pencil className="size-4" aria-hidden="true" />
            Modifier mon nom
          </button>
          {profile.lock ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => open('change')} className={`${BUTTON} flex items-center justify-center gap-2`}>
                <KeyRound className="size-4" aria-hidden="true" />
                Changer le mot de passe
              </button>
              <button type="button" onClick={() => open('unlock')} className={BUTTON}>
                Retirer le verrou
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => open('set')} className={`${BUTTON} flex items-center justify-center gap-2`}>
              <Lock className="size-4" aria-hidden="true" />
              Verrouiller avec un mot de passe
            </button>
          )}
          <button type="button" onClick={signOut} className={`${BUTTON} flex items-center justify-center gap-2`}>
            <LogOut className="size-4" aria-hidden="true" />
            Changer de profil / Se déconnecter
          </button>
          <button type="button" onClick={() => open('delete')} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-medium text-danger focus-visible:outline-2 focus-visible:outline-danger">
            <Trash2 className="size-4" aria-hidden="true" />
            Supprimer ce profil et ses données
          </button>
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <p className="text-sm text-muted">Sans serveur, le profil et ses données restent sur cet appareil : pour les retrouver ailleurs, utilisez la sauvegarde.</p>
        </div>
      )}
    </PanelSection>
  );
}
