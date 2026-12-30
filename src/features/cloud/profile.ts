import { create } from 'zustand';
import { storageKey } from '@/features/account/namespace';
import { applyEntitlements } from '@/features/billing/entitlements';
import { downloadFile } from '@/features/exchange/exchangeActions';
import { LEGAL_VERSION } from '@/features/legal/legal';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { detailsPatch, isMissingFunction, parseOnlineProfile, profileMessage, type ConsentKind, type OnlineProfile, type ProfileDetails } from './profileApi';
import { rpc } from './rpc';

// Profil en ligne du compte connecté : profil détaillé facultatif, accords, offre. Tout passe par les fonctions de la base ; le serveur fait foi.
type Status = 'idle' | 'loading' | 'ready' | 'unavailable';

interface ProfileState {
  status: Status;
  profile: OnlineProfile | null;
  busy: boolean;
  error: string | null;
}

export const useOnlineProfileStore = create<ProfileState>()(() => ({ status: 'idle', profile: null, busy: false, error: null }));

const set = useOnlineProfileStore.setState;
const PENDING_KEY = 'cloud-pending-consents';

interface Pending {
  email: string;
  version: string;
}

const pendingKey = (): string => storageKey(PENDING_KEY);

// Accords donnés à l'inscription : gardés ici jusqu'à la première connexion, car la confirmation par e-mail peut les en séparer.
export function queuePendingConsents(email: string): void {
  try {
    localStorage.setItem(pendingKey(), JSON.stringify({ email: email.trim().toLowerCase(), version: LEGAL_VERSION } satisfies Pending));
  } catch {
    // Stockage refusé : l'invitation à accepter s'affichera à la connexion.
  }
}

export function clearPendingConsents(): void {
  try {
    localStorage.removeItem(pendingKey());
  } catch {
    // Rien à effacer.
  }
}

function readPending(): Pending | null {
  try {
    const raw = JSON.parse(localStorage.getItem(pendingKey()) ?? 'null') as Partial<Pending> | null;
    return raw && typeof raw.email === 'string' && typeof raw.version === 'string' ? { email: raw.email, version: raw.version } : null;
  } catch {
    return null;
  }
}

async function flushPendingConsents(email: string | null): Promise<void> {
  const pending = readPending();
  if (!pending || !email || pending.email !== email.trim().toLowerCase()) return;
  for (const kind of ['terms', 'privacy', 'age'] as const) await rpc('record_consent', { p_kind: kind, p_version: pending.version, p_granted: true });
  clearPendingConsents();
}

async function fetchProfile(): Promise<OnlineProfile | null> {
  const profile = parseOnlineProfile(await rpc('get_my_profile'));
  if (profile) {
    set({ status: 'ready', profile });
    applyEntitlements(profile.entitlements);
  }
  return profile;
}

// Le réglage local des statistiques d'usage et l'accord enregistré doivent dire la même chose : le registre suit ce que la personne a choisi.
let reconciled = false;

async function reconcileAnalytics(profile: OnlineProfile): Promise<void> {
  const wanted = useSettingsStore.getState().usageStats;
  if (reconciled || profile.consents.analytics === wanted) {
    reconciled = true;
    return;
  }
  reconciled = true;
  await rpc('record_consent', { p_kind: 'analytics', p_version: LEGAL_VERSION, p_granted: wanted });
  await fetchProfile();
}

// À la connexion : accords de l'inscription, puis profil, offre et cohérence des statistiques. Sans la dernière migration, l'application continue sans profil détaillé.
export async function syncAfterSignIn(email: string | null): Promise<void> {
  set({ status: 'loading', error: null });
  try {
    await flushPendingConsents(email);
    const profile = await fetchProfile();
    if (!profile) return void set({ status: 'unavailable', profile: null });
    await reconcileAnalytics(profile);
  } catch (error) {
    set({ status: 'unavailable', profile: null, error: isMissingFunction(error) ? null : profileMessage(error) });
  }
}

export function resetOnlineProfile(): void {
  reconciled = false;
  applyEntitlements(null);
  set({ status: 'idle', profile: null, busy: false, error: null });
}

async function act(task: () => Promise<void>): Promise<boolean> {
  set({ busy: true, error: null });
  try {
    await task();
    return true;
  } catch (error) {
    set({ error: profileMessage(error) });
    return false;
  } finally {
    set({ busy: false });
  }
}

// Donne ou retire un accord. Retirer « demographics » efface côté serveur le profil détaillé.
export function setConsent(kind: ConsentKind, granted: boolean): Promise<boolean> {
  return act(async () => {
    await rpc('record_consent', { p_kind: kind, p_version: LEGAL_VERSION, p_granted: granted });
    await fetchProfile();
  });
}

// Accepte d'un coup les conditions, la confidentialité et la confirmation d'âge dans la version en vigueur.
export function acceptLegal(): Promise<boolean> {
  return act(async () => {
    for (const kind of ['terms', 'privacy', 'age'] as const) await rpc('record_consent', { p_kind: kind, p_version: LEGAL_VERSION, p_granted: true });
    await fetchProfile();
  });
}

export function saveDetails(details: ProfileDetails): Promise<boolean> {
  return act(async () => {
    await rpc('update_my_profile', { p_patch: detailsPatch(details) });
    await fetchProfile();
  });
}

// Droit à la portabilité : un fichier avec tout ce que le service garde sur le compte.
export function exportMyData(): Promise<boolean> {
  return act(async () => {
    const data = await rpc('export_my_data');
    downloadFile({ name: 'groad-donnees-en-ligne.json', mime: 'application/json', content: JSON.stringify(data, null, 2) });
  });
}
