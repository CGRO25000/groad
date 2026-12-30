// Adresse d'arrivée des liens envoyés par e-mail par le service d'authentification (page account.html).
export type LandingKind = 'recovery' | 'signup' | 'email_change' | 'invite' | 'magiclink';
export type LandingError = 'expired' | 'denied';

export interface Landing {
  kind: LandingKind | null;
  error: LandingError | null;
}

const KINDS: readonly LandingKind[] = ['recovery', 'signup', 'email_change', 'invite', 'magiclink'];

// Lit le type d'action dans le fragment (#type=recovery…) ou l'erreur (#error=access_denied&error_code=otp_expired…) renvoyés par le service.
export function parseLanding(hash: string, search = ''): Landing {
  const params = new URLSearchParams(`${hash.replace(/^#/, '')}&${search.replace(/^\?/, '')}`);
  const code = params.get('error_code');
  const error: LandingError | null = code === 'otp_expired' ? 'expired' : params.has('error') || code ? 'denied' : null;
  return { kind: KINDS.find((kind) => kind === params.get('type')) ?? null, error };
}

// Message du service refusant le changement de mot de passe, en français.
export function passwordMessage(error: unknown): string {
  switch ((error as { code?: string } | null)?.code) {
    case 'weak_password':
      return 'Mot de passe trop faible : ajoutez des lettres, des chiffres ou des caractères.';
    case 'same_password':
      return "Choisissez un mot de passe différent de l'ancien.";
    case 'over_request_rate_limit':
      return 'Trop de tentatives : réessayez dans quelques minutes.';
    default:
      return 'Changement impossible : le lien a peut-être expiré, demandez-en un nouveau.';
  }
}
