import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin, type ResolvedConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Chemin du site : « / » (domaine propre, Netlify) ou « /groad/ » (GitHub Pages), fixé par GROAD_BASE à la construction.
const baseSegment = (process.env.GROAD_BASE ?? '').trim().replace(/^\/+|\/+$/g, '');
const base = baseSegment ? `/${baseSegment}/` : '/';
const atBase = (page: string) => new RegExp(`^${base.replace(/\//g, '\\/')}${page}`);

// Le simulateur téléphone (public/phone.html) et ses services simulés (public/demo-services.js) restent hors de la version publiée ; GROAD_PHONE=1 les garde pour les essais.
function withoutPhoneTestPage(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'groad-no-phone-page',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    closeBundle() {
      if (!process.env.GROAD_PHONE) {
        for (const file of ['phone.html', 'demo-services.js']) rmSync(resolve(config.root, config.build.outDir, file), { force: true });
      }
    },
  };
}

// Politique de sécurité (build seulement : le serveur de développement injecte des scripts en ligne) : seuls les scripts de l'application
// et le script de thème d'index.html (par empreinte) s'exécutent ; ni plugin, ni <base> détourné.
// Avec la connexion Google, le script et la fenêtre du bouton officiel sont ajoutés, et rien d'autre.
function contentSecurityPolicy(googleSignIn: boolean): Plugin {
  return {
    name: 'groad-csp',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
        // Le navigateur normalise les fins de ligne (CRLF -> LF) avant de calculer l'empreinte.
        (m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`,
      );
      const scripts = ["'self'", ...inline, ...(googleSignIn ? ['https://accounts.google.com/gsi/client'] : [])].join(' ');
      const policy = [
        `script-src ${scripts}`,
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "worker-src 'self' blob:",
        ...(googleSignIn ? ["frame-src 'self' blob: data: https://accounts.google.com/gsi/"] : []),
      ].join('; ');
      return { html, tags: [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }] };
    },
  };
}

export default defineConfig(({ mode }) => {
  const googleSignIn = /\.apps\.googleusercontent\.com$/.test(loadEnv(mode, process.cwd(), 'VITE_').VITE_GOOGLE_CLIENT_ID?.trim() ?? '');
  return {
    define: { __APP_VERSION__: JSON.stringify(version) },
    base,
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    plugins: [
      react(),
      tailwindcss(),
      contentSecurityPolicy(googleSignIn),
      withoutPhoneTestPage(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
        manifest: {
          id: base,
          name: 'Groad',
          short_name: 'Groad',
          description: 'Navigation GPS off-road, hors ligne : voiture, moto, quad, vélo, randonnée.',
          lang: 'fr',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'any',
          background_color: '#1e2126',
          theme_color: '#1e2126',
          categories: ['navigation', 'maps', 'sports'],
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest}'],
          // La page de test « affichage téléphone » et la page de suivi en direct (autonome, ouverte par des personnes qui n'ont pas l'application) ne sont ni mises hors ligne ni remplacées par l'application.
          globIgnores: ['phone.html', 'demo-services.js', 'live.html', 'account.html', 'privacy.html', 'terms.html'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [atBase('phone\\.html'), atBase('live\\.html'), atBase('account\\.html'), atBase('privacy\\.html'), atBase('terms\\.html'), atBase('api\\/')],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          // Cartes téléchargées pour l'usage hors ligne (voir public/offline-tiles-sw.js).
          importScripts: ['offline-tiles-sw.js'],
        },
      }),
    ],
    build: {
      // Deux pages : l'application et la page de suivi en direct.
      rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), live: fileURLToPath(new URL('./live.html', import.meta.url)), account: fileURLToPath(new URL('./account.html', import.meta.url)) } },
      // MapLibre (~1 Mo) est isolé dans son propre chunk chargé à la demande.
      chunkSizeWarningLimit: 1100,
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
