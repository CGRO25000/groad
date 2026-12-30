import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MIN_PASSWORD_CHARS } from '@/features/account/accounts';
import { FIELD, PRIMARY } from '@/features/account/ui';
import { CLOUD_KEY, CLOUD_URL, cloudConfigured } from '../config';
import { parseLanding, passwordMessage } from './landing';

type Step = 'checking' | 'form' | 'saving' | 'done' | 'confirmed' | 'invalid' | 'expired' | 'unconfigured';

const WAIT_MS = 8_000;

function Card({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface p-4 text-fg">
      <div className="w-full max-w-sm space-y-4 rounded-3xl bg-surface-2 p-6 ring-1 ring-line">
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}

const Text = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">{children}</p>;

const OpenGroad = () => (
  <a href={import.meta.env.BASE_URL} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
    Ouvrir Groad
  </a>
);

// Page ouverte depuis un lien de l'e-mail du compte : nouveau mot de passe, ou adresse confirmée. Aucune session n'est gardée ici.
export default function AccountPage() {
  const landing = useMemo(() => parseLanding(location.hash, location.search), []);
  const [step, setStep] = useState<Step>(() => {
    if (!cloudConfigured) return 'unconfigured';
    if (landing.error) return landing.error === 'expired' ? 'expired' : 'invalid';
    return landing.kind === null ? 'invalid' : 'checking';
  });
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const client = useRef<SupabaseClient | null>(null);

  useEffect(() => {
    if (step !== 'checking') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop: (() => void) | undefined;
    void import('@supabase/supabase-js').then(({ createClient }) => {
      if (!active) return;
      const created = createClient(CLOUD_URL as string, CLOUD_KEY as string, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: true } });
      client.current = created;
      const { data } = created.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') setStep('form');
        else if (event === 'SIGNED_IN' && landing.kind !== 'recovery') setStep('confirmed');
      });
      stop = () => data.subscription.unsubscribe();
      timer = setTimeout(() => setStep((current) => (current === 'checking' ? 'invalid' : current)), WAIT_MS);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      stop?.();
    };
    // Le lien se lit une seule fois, à l'ouverture de la page.
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 'saving') return;
    if (password.length < MIN_PASSWORD_CHARS) return setError(`Le mot de passe doit compter au moins ${MIN_PASSWORD_CHARS} caractères.`);
    if (password !== again) return setError('Les deux mots de passe ne sont pas identiques.');
    setError(null);
    setStep('saving');
    const auth = client.current?.auth;
    const { error: failure } = (await auth?.updateUser({ password })) ?? { error: new Error('Session absente') };
    if (failure) {
      setError(passwordMessage(failure));
      setStep('form');
      return;
    }
    await auth?.signOut({ scope: 'local' }).catch(() => {});
    setStep('done');
  };

  switch (step) {
    case 'checking':
      return (
        <Card title="Vérification du lien…">
          <Text>Un instant.</Text>
        </Card>
      );
    case 'form':
    case 'saving':
      return (
        <Card title="Nouveau mot de passe">
          <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3">
            <div>
              <label htmlFor="new-password" className="mb-1 block text-sm font-medium">
                Nouveau mot de passe ({MIN_PASSWORD_CHARS} caractères minimum)
              </label>
              <input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={200} aria-invalid={error !== null} className={FIELD} />
            </div>
            <div>
              <label htmlFor="new-password-again" className="mb-1 block text-sm font-medium">
                Confirmer le mot de passe
              </label>
              <input id="new-password-again" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" maxLength={200} aria-invalid={error !== null} className={FIELD} />
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <button type="submit" disabled={step === 'saving'} className={PRIMARY}>
              Changer le mot de passe
            </button>
          </form>
        </Card>
      );
    case 'done':
      return (
        <Card title="Mot de passe modifié">
          <Text>Vous pouvez maintenant vous connecter à Groad avec votre nouveau mot de passe.</Text>
          <OpenGroad />
        </Card>
      );
    case 'confirmed':
      return (
        <Card title="Adresse confirmée">
          <Text>Votre adresse e-mail est confirmée. Ouvrez Groad et connectez-vous.</Text>
          <OpenGroad />
        </Card>
      );
    case 'expired':
      return (
        <Card title="Lien expiré">
          <Text>Ce lien n'est plus valable. Dans Groad, ouvrez Paramètres › Compte en ligne et demandez-en un nouveau avec « Mot de passe oublié ».</Text>
          <OpenGroad />
        </Card>
      );
    case 'unconfigured':
      return (
        <Card title="Service indisponible">
          <Text>Le service en ligne n'est pas configuré sur ce site.</Text>
        </Card>
      );
    default:
      return (
        <Card title="Lien invalide">
          <Text>Ce lien est incomplet ou a déjà été utilisé. Demandez-en un nouveau depuis Groad.</Text>
          <OpenGroad />
        </Card>
      );
  }
}
