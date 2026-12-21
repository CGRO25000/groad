interface ImportMetaEnv {
  // Identifiant client OAuth Google (« …apps.googleusercontent.com ») ; sans lui, la connexion Google n'est pas proposée.
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

// Version de package.json, injectée par vite.config.ts.
declare const __APP_VERSION__: string;
