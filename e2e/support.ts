import { expect, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

// Erreurs de console à traiter comme des échecs. Les requêtes réseau refusées (tuiles de carte hors ligne en CI) n'en sont pas.
export function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`erreur : ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    if (/Content Security Policy|Refused to/i.test(text)) problems.push(text);
    else if (message.type() === 'error' && !/Failed to load resource|net::ERR|AJAXError|Failed to fetch|NetworkError/i.test(text)) problems.push(text);
  });
  return problems;
}

// Trace GPX d'une soixantaine de points près de Bienne, avec un point d'intérêt.
export function gpxFile(name = 'Sortie E2E'): { name: string; mimeType: string; buffer: Buffer } {
  const points = Array.from({ length: 60 }, (_, i) => {
    const lat = 47.2 + i * 0.0003;
    const lon = 7.1 + i * 0.0005 + Math.sin(i / 6) * 0.0004;
    const time = new Date(Date.UTC(2025, 5, 21, 8, 0, i * 20)).toISOString();
    return `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${700 + i * 2}</ele><time>${time}</time></trkpt>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="47.2085" lon="7.121"><name>Point E2E</name></wpt><trk><name>${name}</name><type>driving</type><trkseg>${points.join('')}</trkseg></trk></gpx>`;
  return { name: 'sortie.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml) };
}

// Charge utile d'un lien de partage (#r1=…), écrite indépendamment de l'application : version 1, activité 0, nom, points en deltas (1e-5 degré).
export function sharePayload(name: string, coords: [number, number][]): string {
  const out: number[] = [1, 0];
  const varint = (value: number) => {
    let v = value;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    out.push(v);
  };
  const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
  const nameBytes = [...Buffer.from(name, 'utf8')];
  varint(nameBytes.length);
  out.push(...nameBytes);
  varint(coords.length);
  let px = 0;
  let py = 0;
  for (const [lng, lat] of coords) {
    const x = Math.round(lng * 1e5);
    const y = Math.round(lat * 1e5);
    varint(zigzag(x - px));
    varint(zigzag(y - py));
    px = x;
    py = y;
  }
  return Buffer.from(out).toString('base64url');
}

export const SHARED_COORDS: [number, number][] = Array.from({ length: 12 }, (_, i) => [7.1 + i * 0.002, 47.2 + i * 0.0015 + Math.sin(i) * 0.0004]);

// Crée un profil par l'assistant d'accueil (écran de connexion affiché) et attend la carte.
export async function createProfileViaUi(page: Page, name: string, options: { password?: string; country?: string; activity?: string; vehicleName?: string } = {}): Promise<void> {
  await page.getByRole('button', { name: /Créer mon profil|Ajouter un profil/ }).click();
  await page.getByLabel('Votre nom').fill(name);
  if (options.password) {
    await page.getByRole('switch', { name: /Verrouiller avec un mot de passe/ }).click();
    await page.getByLabel(/^Mot de passe/).fill(options.password);
  }
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: "D'où venez-vous ?" })).toBeVisible();
  if (options.country) await page.getByLabel("Pays d'origine").selectOption(options.country);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: 'Comment roulez-vous ?' })).toBeVisible();
  if (options.activity) await page.getByRole('radio', { name: options.activity }).click();
  if (options.vehicleName) await page.getByLabel(/^Nom du véhicule/).fill(options.vehicleName);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: 'En navigation' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: 'Vos données, vos choix' })).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible({ timeout: 20_000 });
}

export async function openRoutes(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Mes parcours' }).click();
}

// Importe la trace d'exemple depuis « Mes parcours » et affiche l'onglet des traces enregistrées.
export async function importSampleTrack(page: Page): Promise<void> {
  await openRoutes(page);
  await page.locator('input[type=file]').first().setInputFiles(gpxFile());
  await page.getByRole('dialog', { name: 'Importer un parcours' }).getByRole('button', { name: /^Importer \(/ }).click();
  await expect(page.getByText(/importé/)).toBeVisible();
  const tab = page.getByRole('tab', { name: /Enregistrés/ });
  if (!(await tab.isVisible())) await openRoutes(page);
  await tab.click();
}

type Point = [number, number];

// Parcours Groad en ligne droite (cinq points), prêt à importer dans « Mes parcours ».
export function routeFile(name: string, from: Point, to: Point): { name: string; mimeType: string; buffer: Buffer } {
  const coords = Array.from({ length: 6 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5]);
  const route = { name, activity: '4x4', points: [from, to], closed: false, legs: [{ coords, split: { road: 600, track: 1200, path: 200 } }] };
  return { name: `${name}.groad.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'groad', version: 1, kind: 'route', exportedAt: 1, route })) };
}

// Trois étapes qui se suivent près de Bienne.
export const TRIP_STAGES: { name: string; from: Point; to: Point }[] = [
  { name: 'Jura nord', from: [7.1, 47.2], to: [7.14, 47.2] },
  { name: 'Jura centre', from: [7.14, 47.2], to: [7.18, 47.22] },
  { name: 'Jura sud', from: [7.18, 47.22], to: [7.22, 47.22] },
];

// Importe les parcours donnés dans « Mes parcours », puis ferme le panneau.
export async function importRoutes(page: Page, stages = TRIP_STAGES): Promise<void> {
  await openRoutes(page);
  for (const stage of stages) {
    await page.locator('input[type=file]').first().setInputFiles(routeFile(stage.name, stage.from, stage.to));
    await expect(page.getByText(`« ${stage.name} » importé`)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
}

export async function openTrips(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Voyages', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /^Voyage/ })).toBeVisible();
}

// Crée un voyage nommé depuis le panneau Voyages (déjà ouvert) : son détail s'affiche.
export async function createTrip(page: Page, name: string): Promise<void> {
  await page.getByLabel('Nom du nouveau voyage').fill(name);
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

// Ajoute à l'onglet Étapes du voyage ouvert les parcours donnés, dans l'ordre.
export async function addStages(page: Page, names = TRIP_STAGES.map((s) => s.name)): Promise<void> {
  await page.getByRole('button', { name: 'Ajouter une étape' }).click();
  for (const name of names) await page.getByRole('button', { name: new RegExp(`^${name} `) }).click();
  await expect(page.getByRole('list', { name: 'Étapes du voyage' }).getByRole('listitem')).toHaveCount(names.length);
}

// Remplace le presse-papiers par un espion : la dernière valeur copiée se lit avec `copied`.
export async function spyClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ((window as unknown as { copied?: string }).copied = text, Promise.resolve()) }, configurable: true });
  });
}

export const copied = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');

// Ouvre la fenêtre « Partager ou exporter » et choisit une ligne (la fenêtre se referme ensuite).
export async function shareAction(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Partager ou exporter' }).click();
  const dialog = page.getByRole('dialog', { name: /^Partager/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name }).click();
}

// Trois lieux qui se suivent d'environ 140 km au total (coordonnées WGS84 saisissables dans la recherche de lieu).
export const AUTO_PLACES = ['47.1368, 7.2476', '46.6863, 7.8632', '46.0207, 7.7491'];

// Réglages d'un profil d'essai qui a déjà autorisé le calcul d'itinéraire, à moto.
export async function allowRouting(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { routingConsent: true, defaultActivity: 'moto' }, version: 2 })));
}

// Faux serveur d'itinéraire : une droite entre les deux lieux, au format GeoJSON de BRouter ; `fail` répond « aucun chemin ».
export async function mockRouter(page: Page, options: { fail?: boolean } = {}): Promise<void> {
  await page.route('https://brouter.de/**', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') return route.fulfill({ json: { profileid: 'custom_e2e' } });
    if (options.fail) return route.fulfill({ status: 400, contentType: 'text/plain', body: 'datafile not found: not mapped' });
    const [from, to] = (new URL(request.url()).searchParams.get('lonlats') ?? '').split('|').map((p) => p.split(',').map(Number));
    const coordinates = Array.from({ length: 11 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10, 500]);
    const meters = Math.round(Math.hypot((to[0] - from[0]) * 111_195 * Math.cos((from[1] * Math.PI) / 180), (to[1] - from[1]) * 111_195));
    const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'];
    const row = [String(Math.round(to[0] * 1e6)), String(Math.round(to[1] * 1e6)), '500', String(meters), '0', '0', '0', '0', '0', 'highway=secondary surface=asphalt', '', '0', '0'];
    return route.fulfill({ json: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { 'track-length': String(meters), messages: [header, row] }, geometry: { type: 'LineString', coordinates } }] } });
  });
}

// Cartes sans aucun lieu et sans relief : la recherche de pauses et d'hébergements ne trouve rien, quel que soit le réseau.
export async function blankMapData(page: Page): Promise<void> {
  await page.route('https://tiles.openfreemap.org/planet', (route) => route.fulfill({ json: { tiles: ['https://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } }));
  await page.route('https://tiles.openfreemap.org/planet/v1/**', (route) => route.fulfill({ status: 204 }));
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort());
}

// Fausse météo Open-Meteo : un point par coordonnée demandée, dégagée sur la première moitié du trajet puis pluvieuse ; heures de H-6 à H+42, toutes à l'heure pleine.
export async function mockForecast(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route('https://api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    asked.push(route.request().url());
    const count = (url.searchParams.get('latitude') ?? '').split(',').length;
    const first = Math.floor(Date.now() / 3_600_000) * 3600 - 6 * 3600;
    const time = Array.from({ length: 48 }, (_, i) => first + i * 3600);
    const item = (rain: boolean) => ({
      hourly: {
        time,
        temperature_2m: time.map(() => (rain ? 9 : 16)),
        precipitation: time.map(() => (rain ? 2.4 : 0)),
        precipitation_probability: time.map(() => (rain ? 90 : 0)),
        wind_speed_10m: time.map(() => 12),
        wind_gusts_10m: time.map(() => 20),
        weather_code: time.map(() => (rain ? 63 : 0)),
      },
    });
    const items = Array.from({ length: count }, (_, i) => item(i >= count / 2));
    return route.fulfill({ json: count === 1 ? items[0] : items });
  });
  return asked;
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// Tuile d'altitude Terrarium (PNG 256×256) où l'altitude monte de 2 m par pixel vers l'est, à partir de 500 m : tout parcours vers l'est y monte.
export function terrariumTile(): Buffer {
  const size = 256;
  const row = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x++) {
    const value = 500 + x * 2 + 32768;
    row[1 + x * 3] = value >> 8;
    row[2 + x * 3] = value & 255;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Ajoute un lieu (coordonnées) à l'itinéraire automatique du voyage ouvert.
export async function addPlace(page: Page, coordinates: string): Promise<void> {
  const list = page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem');
  const before = await list.count();
  const field = page.getByRole('combobox', { name: 'Ajouter un lieu au voyage' });
  await field.fill(coordinates);
  await expect(page.getByRole('option').first()).toBeVisible();
  await field.press('Enter');
  await expect(list).toHaveCount(before + 1);
}

// Crée un voyage de deux jours par l'itinéraire automatique (serveur d'itinéraire simulé) : le panneau Voyages reste ouvert sur ses étapes.
export async function buildAutoTrip(page: Page, name: string): Promise<void> {
  await openTrips(page);
  await createTrip(page, name);
  await page.getByRole('tab', { name: 'Réglages', exact: true }).click();
  await page.getByRole('radio', { name: '3 h' }).click();
  await page.getByRole('tab', { name: 'Étapes', exact: true }).click();
  for (const place of AUTO_PLACES) await addPlace(page, place);
  await page.getByRole('button', { name: /^Calculer l'itinéraire/ }).click();
  await expect(page.getByRole('list', { name: 'Étapes du voyage' }).locator(':scope > li')).toHaveCount(2, { timeout: 60_000 });
}

const varint = (value: number): number[] => {
  const out: number[] = [];
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
};
const zigzag = (n: number): number => (n << 1) ^ (n >> 31);
// Champ protobuf à contenu de longueur donnée.
const lengthDelimited = (field: number, bytes: number[]): number[] => [...varint((field << 3) | 2), ...varint(bytes.length), ...bytes];
const text = (value: string): number[] => [...Buffer.from(value, 'utf8')];

export interface MockPlace {
  name: string;
  cls: 'city' | 'town' | 'village' | 'hamlet' | 'suburb';
  lng: number;
  lat: number;
}

// Tuile vectorielle (format MVT) à la couche « place » : les lieux donnés qui tombent dans la tuile z/x/y, écrits indépendamment de l'application.
export function placeTile(z: number, x: number, y: number, places: MockPlace[]): Buffer {
  const n = 2 ** z;
  const features: number[] = [];
  const values: number[] = [];
  let valueIndex = 0;
  for (const place of places) {
    const worldX = ((place.lng + 180) / 360) * n;
    const rad = (place.lat * Math.PI) / 180;
    const worldY = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const px = Math.round((worldX - x) * 4096);
    const py = Math.round((worldY - y) * 4096);
    if (px < 0 || px >= 4096 || py < 0 || py >= 4096) continue;
    const tags = [0, valueIndex, 1, valueIndex + 1];
    valueIndex += 2;
    values.push(...lengthDelimited(4, lengthDelimited(1, text(place.cls))), ...lengthDelimited(4, lengthDelimited(1, text(place.name))));
    const geometry = [9, zigzag(px), zigzag(py)];
    features.push(
      ...lengthDelimited(2, [
        ...lengthDelimited(2, tags.flatMap((t) => varint(t))),
        ...varint((3 << 3) | 0),
        1,
        ...lengthDelimited(4, geometry.flatMap((g) => varint(g))),
      ]),
    );
  }
  const layer = [
    ...lengthDelimited(1, text('place')),
    ...features,
    ...lengthDelimited(3, text('class')),
    ...lengthDelimited(3, text('name')),
    ...values,
    ...varint((5 << 3) | 0),
    ...varint(4096),
    ...varint((15 << 3) | 0),
    2,
  ];
  return Buffer.from(lengthDelimited(3, layer));
}

// Le service de cartes ne connaît que ces lieux : les noms de localités du survol viennent de là, sans Internet.
export async function mockPlaces(page: Page, places: MockPlace[]): Promise<void> {
  await page.route('https://tiles.openfreemap.org/planet', (route) => route.fulfill({ json: { tiles: ['https://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } }));
  await page.route('https://tiles.openfreemap.org/planet/v1/**', (route) => {
    const [z, x, y] = new URL(route.request().url()).pathname.replace(/\.pbf$/, '').split('/').slice(-3).map(Number);
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: placeTile(z, x, y, places) });
  });
}
