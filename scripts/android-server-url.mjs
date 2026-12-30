// Fait charger à l'application Android un site distant (ex. le site Netlify) au lieu de la copie embarquée : à lancer après `cap sync android`.
// Le site reste la seule source de l'application ; Android n'apporte que le suivi GPS écran verrouillé. Sans adresse, rien ne change.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'android/app/src/main/assets/capacitor.config.json';

const url = (process.argv[2] ?? process.env.CAPACITOR_SERVER_URL ?? '').trim().replace(/\/+$/, '');
if (!url) {
  console.log("Aucune adresse : l'application Android garde sa copie embarquée.");
  process.exit(0);
}
if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(url)) {
  console.error(`Adresse refusée (https et nom de domaine uniquement, sans chemin) : ${url}`);
  process.exit(1);
}

const config = JSON.parse(readFileSync(FILE, 'utf8'));
config.server = { ...config.server, url };
writeFileSync(FILE, `${JSON.stringify(config, null, 2)}\n`);
console.log(`L'application Android chargera ${url}`);
