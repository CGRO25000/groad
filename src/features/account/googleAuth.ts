// Connexion Google (Google Identity Services). Sans serveur, la signature du jeton n'est pas vérifiée : l'identité Google sert à ouvrir
// un profil local (nom, e-mail, photo), jamais à protéger des données distantes.
import { isNative } from '@/lib/platform';

export interface GoogleIdentity {
  sub: string;
  name: string;
  email?: string;
  picture?: string;
}

export class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

const CLIENT_ID_PATTERN = /^[\w-]+(\.[\w-]+)*\.apps\.googleusercontent\.com$/;
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
// Le bouton Google ne peut pas s'afficher dans l'application Android (origine de la WebView non autorisée) : les profils locaux et le compte en ligne y suffisent.
export const googleConfigured = CLIENT_ID_PATTERN.test(GOOGLE_CLIENT_ID) && !isNative();

export function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) throw new GoogleAuthError('Réponse Google invalide.');
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) throw new Error('payload');
    return payload as Record<string, unknown>;
  } catch {
    throw new GoogleAuthError('Réponse Google illisible.');
  }
}

export interface CredentialCheck {
  clientId: string;
  nonce: string;
  now?: number;
}

export function identityFromCredential(jwt: string, check: CredentialCheck): GoogleIdentity {
  const claims = decodeJwtPayload(jwt);
  const now = check.now ?? Date.now();
  if (typeof claims.iss !== 'string' || !ISSUERS.includes(claims.iss)) throw new GoogleAuthError('Émetteur Google inattendu.');
  if (claims.aud !== check.clientId) throw new GoogleAuthError("Ce jeton n'est pas destiné à cette application.");
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) throw new GoogleAuthError('La connexion Google a expiré, recommencez.');
  if (claims.nonce !== check.nonce) throw new GoogleAuthError('Connexion Google rejetée (nonce).');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 80) throw new GoogleAuthError('Identifiant Google manquant.');

  const email = typeof claims.email === 'string' && claims.email_verified !== false ? claims.email.trim().toLowerCase().slice(0, 120) : undefined;
  const given = typeof claims.name === 'string' ? claims.name : typeof claims.given_name === 'string' ? claims.given_name : '';
  const name = given.replace(/\s+/g, ' ').trim().slice(0, 40) || email?.split('@')[0] || 'Utilisateur Google';
  const picture = typeof claims.picture === 'string' && claims.picture.startsWith('https://') && claims.picture.length <= 600 ? claims.picture : undefined;
  return { sub: claims.sub, name, email, picture };
}

interface GoogleIdApi {
  initialize: (config: { client_id: string; callback: (response: { credential?: string }) => void; nonce: string; auto_select: boolean }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}

export interface GoogleGlobal {
  accounts: { id: GoogleIdApi };
}

const GSI_URL = 'https://accounts.google.com/gsi/client';
let gsiPromise: Promise<GoogleGlobal> | null = null;

export function loadGoogle(): Promise<GoogleGlobal> {
  const existing = (window as unknown as { google?: GoogleGlobal }).google;
  if (existing?.accounts?.id) return Promise.resolve(existing);
  gsiPromise ??= new Promise<GoogleGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GSI_URL;
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { google?: GoogleGlobal }).google;
      if (api?.accounts?.id) resolve(api);
      else reject(new GoogleAuthError('Service Google indisponible.'));
    };
    script.onerror = () => {
      script.remove();
      gsiPromise = null;
      reject(new GoogleAuthError('Impossible de joindre Google. Vérifiez votre connexion.'));
    };
    document.head.appendChild(script);
  });
  return gsiPromise;
}

export function randomNonce(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
