import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { MIN_PASSWORD_CHARS, isValidEmail } from '@/features/account/accounts';
import { storageKey } from '@/features/account/namespace';
import { platformName } from '@/lib/platform';
import { CLOUD_KEY, CLOUD_URL, cloudConfigured } from './config';
import { rpc, setTokenSource } from './rpc';

// Compte en ligne du profil actif (Supabase Auth). Le client Supabase est chargé à la demande : tant que personne ne se connecte, il n'est pas téléchargé.
export type CloudStatus = 'off' | 'signedOut' | 'signedIn';

interface CloudState {
  status: CloudStatus;
  email: string | null;
  busy: boolean;
  info: string | null;
  error: string | null;
}

export const useCloudStore = create<CloudState>()(() => ({
  status: cloudConfigured ? 'signedOut' : 'off',
  email: null,
  busy: false,
  info: null,
  error: null,
}));

const set = useCloudStore.setState;
const TOUCH_KEY = 'cloud-touched';
const DAY_MS = 86_400_000;

const authKey = (): string => storageKey('cloud-auth');

let clientPromise: Promise<SupabaseClient> | null = null;

function client(): Promise<SupabaseClient> {
  return (clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const created = createClient(CLOUD_URL as string, CLOUD_KEY as string, {
      auth: { storageKey: authKey(), persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    created.auth.onAuthStateChange((_event, session) => apply(session));
    return created;
  }));
}

function apply(session: Session | null): void {
  set({ status: session ? 'signedIn' : 'signedOut', email: session?.user.email ?? null });
}

export function authMessage(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string; status?: number };
  switch (e.code) {
    case 'invalid_credentials':
      return 'E-mail ou mot de passe incorrect.';
    case 'email_not_confirmed':
      return "Confirmez d'abord votre adresse : un message vous a été envoyé à l'inscription.";
    case 'user_already_exists':
    case 'email_exists':
      return 'Un compte existe déjà pour cette adresse : connectez-vous.';
    case 'weak_password':
      return 'Mot de passe trop faible : ajoutez des lettres, des chiffres ou des caractères.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Trop de tentatives : réessayez dans quelques minutes.';
    case 'signup_disabled':
      return "Les inscriptions sont fermées sur ce service.";
    default:
      break;
  }
  if (e.status === 0 || /fetch|network|failed to/i.test(e.message ?? '')) return 'Service en ligne injoignable : vérifiez votre connexion.';
  return 'Opération impossible : réessayez dans un instant.';
}

export function validateCredentials(email: string, password: string): string | null {
  if (!isValidEmail(email)) return 'Indiquez une adresse e-mail valide.';
  if (password.length < MIN_PASSWORD_CHARS) return `Le mot de passe doit compter au moins ${MIN_PASSWORD_CHARS} caractères.`;
  return null;
}

// Une fois par jour au plus : date de dernière activité, plateforme et version dans le profil.
async function touchProfile(): Promise<void> {
  try {
    const last = Number(localStorage.getItem(TOUCH_KEY) ?? 0);
    if (Date.now() - last < DAY_MS) return;
    await rpc('touch_profile', { p_platform: platformName(), p_app: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null, p_locale: navigator.language });
    localStorage.setItem(TOUCH_KEY, String(Date.now()));
  } catch {
    // Le profil se mettra à jour une prochaine fois.
  }
}

// Reprend la session du profil s'il y en a une ; ne charge pas Supabase sinon.
export function bootAuth(): void {
  if (!cloudConfigured) return;
  setTokenSource(async () => {
    if (useCloudStore.getState().status !== 'signedIn') return null;
    const { data } = await (await client()).auth.getSession();
    return data.session?.access_token ?? null;
  });
  let hasSession = false;
  try {
    hasSession = localStorage.getItem(authKey()) !== null;
  } catch {
    // Stockage refusé : pas de session à reprendre.
  }
  if (!hasSession) return;
  void client()
    .then((c) => c.auth.getSession())
    .then(({ data }) => {
      apply(data.session);
      if (data.session) void touchProfile();
    })
    .catch(() => {});
}

async function run(action: () => Promise<void>): Promise<boolean> {
  set({ busy: true, error: null, info: null });
  try {
    await action();
    return useCloudStore.getState().error === null;
  } catch (error) {
    set({ error: authMessage(error) });
    return false;
  } finally {
    set({ busy: false });
  }
}

export function signIn(email: string, password: string): Promise<boolean> {
  return run(async () => {
    const invalid = validateCredentials(email, password);
    if (invalid) return void set({ error: invalid });
    const { data, error } = await (await client()).auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    apply(data.session);
    void touchProfile();
  });
}

export function signUp(email: string, password: string): Promise<boolean> {
  return run(async () => {
    const invalid = validateCredentials(email, password);
    if (invalid) return void set({ error: invalid });
    const { data, error } = await (await client()).auth.signUp({ email: email.trim(), password });
    if (error) throw error;
    // Avec la confirmation par e-mail, Supabase répond sans erreur pour une adresse déjà inscrite : aucune identité n'est alors renvoyée.
    if (data.user && (data.user.identities?.length ?? 1) === 0) return void set({ error: authMessage({ code: 'user_already_exists' }) });
    if (data.session) {
      apply(data.session);
      void touchProfile();
      return;
    }
    set({ info: `Un message de confirmation est envoyé à ${email.trim()} : ouvrez le lien, puis connectez-vous.` });
  });
}

export function signOut(): Promise<boolean> {
  return run(async () => {
    await (await client()).auth.signOut();
    apply(null);
  });
}

// Supprime le compte, son profil et ses statistiques côté serveur, puis ferme la session sur cet appareil.
export function deleteAccount(): Promise<boolean> {
  return run(async () => {
    await rpc('delete_my_account');
    await (await client()).auth.signOut({ scope: 'local' });
    apply(null);
  });
}
