import { ArrowLeft, Eye, EyeOff, Lock, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AuthBackdrop } from '@/components/brand/AuthBackdrop';
import { Logo, Wordmark } from '@/components/brand/Logo';
import { AccountError, findGoogleProfile, hasLegacyData, loadProfiles, startSession, updateProfile, type Profile } from './accounts';
import { Avatar } from './Avatar';
import { GoogleButton } from './GoogleButton';
import { googleConfigured, type GoogleIdentity } from './googleAuth';
import { Onboarding } from './Onboarding';
import { verifyLock } from './password';
import { FIELD, PRIMARY, SECONDARY, SECONDARY_AUTO } from './ui';

type View = { name: 'home' } | { name: 'password'; profile: Profile } | { name: 'create'; google?: GoogleIdentity };

function useNetwork(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

function UnlockForm({ profile, onBack, onUnlocked }: { profile: Profile; onBack: () => void; onUnlocked: () => void }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !profile.lock) return;
    setBusy(true);
    const ok = await verifyLock(password, profile.lock);
    if (ok) {
      onUnlocked();
      return;
    }
    setBusy(false);
    setError('Mot de passe incorrect.');
    input.current?.focus();
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <div className="flex items-center gap-3">
        <Avatar name={profile.name} picture={profile.picture} size={52} />
        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold">{profile.name}</h2>
          <p className="text-sm text-muted">Ce profil est verrouillé.</p>
        </div>
      </div>
      <div>
        <label htmlFor="unlock-password" className="mb-1 block text-sm font-medium">
          Mot de passe
        </label>
        <div className="relative">
          <input
            ref={input}
            id="unlock-password"
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
            autoComplete="current-password"
            aria-invalid={error !== null}
            aria-describedby={error ? 'unlock-error' : undefined}
            className={`${FIELD} pr-14`}
          />
          <button
            type="button"
            aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            aria-pressed={show}
            onClick={() => setShow(!show)}
            className="absolute top-0 right-0 grid size-12 place-items-center rounded-2xl text-muted focus-visible:outline-2 focus-visible:outline-accent"
          >
            {show ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
          </button>
        </div>
        {error && (
          <p id="unlock-error" role="alert" className="mt-1 text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={onBack} className={`${SECONDARY_AUTO} shrink-0`}>
          <ArrowLeft className="size-5" aria-hidden="true" />
          Retour
        </button>
        <button type="submit" disabled={busy || password.length === 0} className={PRIMARY}>
          {busy ? 'Vérification…' : 'Ouvrir'}
        </button>
      </div>
    </form>
  );
}

// Écran de connexion : choix d'un profil de l'appareil, création d'un profil (assistant) ou connexion Google.
export function AuthScreen({ onAuthenticated }: { onAuthenticated: (profile: Profile) => void }) {
  const [profiles] = useState(() => loadProfiles(localStorage).sort((a, b) => b.lastLoginAt - a.lastLoginAt));
  const [view, setView] = useState<View>({ name: 'home' });
  const [notice, setNotice] = useState<string | null>(null);
  const online = useNetwork();
  const legacy = useMemo(() => hasLegacyData(localStorage), []);
  const first = profiles.length === 0;

  const enter = (profile: Profile) => {
    try {
      onAuthenticated(startSession(localStorage, profile.id));
    } catch (error) {
      setNotice(error instanceof AccountError ? error.message : 'Impossible d\u2019ouvrir ce profil.');
    }
  };

  const open = (profile: Profile) => {
    setNotice(null);
    if (profile.lock) setView({ name: 'password', profile });
    else enter(profile);
  };

  const onGoogle = (identity: GoogleIdentity) => {
    setNotice(null);
    const existing = findGoogleProfile(localStorage, identity.sub);
    if (existing) {
      const refreshed = updateProfile(localStorage, existing.id, { picture: identity.picture, email: identity.email }) ?? existing;
      enter(refreshed);
    } else setView({ name: 'create', google: identity });
  };

  const google = googleConfigured && (
    <div className="space-y-2">
      {online ? <GoogleButton onIdentity={onGoogle} onError={setNotice} /> : <p className="text-center text-sm text-muted">La connexion Google nécessite une connexion à Internet.</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 overflow-y-auto">
      <AuthBackdrop />
      <main className="relative flex min-h-full flex-col items-center justify-center px-4 pt-[calc(var(--safe-top)+1.5rem)] pb-[calc(var(--safe-bottom)+var(--kb-h)+1.5rem)]">
        <header className="mb-6 flex flex-col items-center text-center">
          <Logo size={view.name === 'create' ? 72 : 96} animated pulse decorative className="drop-shadow-[0_8px_24px_rgba(255,138,31,0.25)]" />
          <h1 className="mt-3 text-4xl leading-none text-fg">
            <Wordmark />
          </h1>
          {view.name !== 'create' && <p className="mt-2 max-w-xs text-sm text-muted">Navigation GPS off-road, hors ligne : voiture, moto, quad, vélo, randonnée.</p>}
        </header>

        <div key={view.name} className="animate-step w-full max-w-md rounded-3xl bg-surface/90 p-5 shadow-2xl ring-1 ring-line backdrop-blur-md">
          {view.name === 'home' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold">{first ? 'Bienvenue' : 'Qui prend la route ?'}</h2>
                <p className="mt-1 text-sm text-muted">
                  {first ? 'Créez votre profil pour commencer. Vos parcours restent sur cet appareil.' : 'Choisissez un profil de cet appareil.'}
                </p>
              </div>
              {!first && (
                <ul className="space-y-2">
                  {profiles.map((profile) => (
                    <li key={profile.id}>
                      <button
                        type="button"
                        onClick={() => open(profile)}
                        className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2 text-left ring-1 ring-line transition-transform active:scale-[0.98] hover:bg-line/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <Avatar name={profile.name} picture={profile.picture} size={44} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{profile.name}</span>
                          <span className="block truncate text-sm text-muted">{profile.provider === 'google' ? (profile.email ?? 'Compte Google') : 'Profil local'}</span>
                        </span>
                        {profile.lock && <Lock className="size-5 shrink-0 text-muted" aria-label="Verrouillé" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-3">
                <button type="button" onClick={() => setView({ name: 'create' })} className={first ? PRIMARY : SECONDARY}>
                  <UserPlus className="size-5" aria-hidden="true" />
                  {first ? 'Créer mon profil' : 'Ajouter un profil'}
                </button>
                {google && (
                  <>
                    <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
                      <span className="h-px flex-1 bg-line" />
                      ou
                      <span className="h-px flex-1 bg-line" />
                    </div>
                    {google}
                  </>
                )}
              </div>
              {notice && (
                <p role="alert" className="text-sm font-medium text-danger">
                  {notice}
                </p>
              )}
            </div>
          )}

          {view.name === 'password' && (
            <UnlockForm
              profile={view.profile}
              onBack={() => setView({ name: 'home' })}
              onUnlocked={() => enter(view.profile)}
            />
          )}

          {view.name === 'create' && (
            <Onboarding
              google={view.google}
              legacy={legacy}
              onCancel={() => setView({ name: 'home' })}
              onCreated={onAuthenticated}
            />
          )}
        </div>

        <p className="mt-5 max-w-sm rounded-xl bg-surface/70 px-3 py-2 text-center text-xs text-muted backdrop-blur-sm">
          Groad n'a pas de serveur : profils, parcours et traces sont enregistrés sur cet appareil. Les cartes viennent d'OpenStreetMap et d'OpenFreeMap.
        </p>
      </main>
    </div>
  );
}
