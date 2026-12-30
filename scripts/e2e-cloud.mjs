// Construit l'application avec un service en ligne factice (dist-cloud) puis joue les essais de e2e-cloud contre elle.
// Usage : npm run e2e:cloud [-- options de playwright test]. Sans fichier .env : aucun vrai projet Supabase n'est contacté.
import { spawnSync } from 'node:child_process';

const FAKE_URL = 'https://groad-test.supabase.co';
// En-tête {"alg":"HS256","typ":"JWT"}, charge {"role":"anon"}, signature factice.
const FAKE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlLXRlc3Q';

const env = { ...process.env, VITE_SUPABASE_URL: FAKE_URL, VITE_SUPABASE_ANON_KEY: FAKE_KEY };

function run(args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-cloud']);
run(['node_modules/@playwright/test/cli.js', 'test', '-c', 'playwright.cloud.config.ts', ...process.argv.slice(2)]);
