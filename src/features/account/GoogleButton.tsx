import { useEffect, useMemo, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, identityFromCredential, loadGoogle, randomNonce, type GoogleIdentity } from './googleAuth';

interface Props {
  onIdentity: (identity: GoogleIdentity) => void;
  onError: (message: string) => void;
}

// Bouton officiel « Continuer avec Google » ; le jeton reçu est contrôlé (destinataire, validité, nonce) avant usage.
export function GoogleButton({ onIdentity, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const nonce = useMemo(randomNonce, []);
  const handlers = useRef({ onIdentity, onError });
  handlers.current = { onIdentity, onError };
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    loadGoogle()
      .then((google) => {
        if (cancelled || !host.current) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce,
          auto_select: false,
          callback: (response) => {
            try {
              handlers.current.onIdentity(identityFromCredential(response.credential ?? '', { clientId: GOOGLE_CLIENT_ID, nonce }));
            } catch (error) {
              handlers.current.onError(error instanceof Error ? error.message : 'Connexion Google impossible.');
            }
          },
        });
        google.accounts.id.renderButton(host.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: 'fr',
          width: Math.min(Math.max(host.current.clientWidth, 200), 400),
        });
        setState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState('failed');
        handlers.current.onError(error instanceof Error ? error.message : 'Service Google indisponible.');
      });
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  return (
    <div className="min-h-12">
      <div ref={host} data-testid="google-button" className="flex min-h-10 justify-center" />
      {state === 'loading' && <p className="text-center text-sm text-muted">Chargement de la connexion Google…</p>}
      {state === 'failed' && <p className="text-center text-sm text-muted">Connexion Google indisponible pour le moment.</p>}
    </div>
  );
}
