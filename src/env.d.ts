interface ImportMetaEnv {
  // Identifiant client OAuth Google (« …apps.googleusercontent.com ») ; sans lui, la connexion Google n'est pas proposée.
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  // Service de réception des suggestions (POST JSON, HTTPS) ; sans lui, VITE_FEEDBACK_EMAIL, puis la copie locale.
  readonly VITE_FEEDBACK_URL?: string;
  // Adresse qui reçoit les suggestions par e-mail (lien « mailto: »).
  readonly VITE_FEEDBACK_EMAIL?: string;
  // Service de suivi en direct (/api/live par défaut) et de synchronisation (/api/sync par défaut), s'ils sont hébergés ailleurs que le site.
  readonly VITE_LIVE_API_URL?: string;
  readonly VITE_SYNC_API_URL?: string;
  // Service en ligne Supabase : adresse du projet et clé publique (« anon » ou « publishable »). Sans eux, ni compte, ni statistiques, et les services /api du site restent utilisés.
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  // Adresse publique du site qui sert la page de suivi (live.html), pour les liens partagés depuis l'application Android.
  readonly VITE_PUBLIC_URL?: string;
}

// Version de package.json, injectée par vite.config.ts.
declare const __APP_VERSION__: string;
