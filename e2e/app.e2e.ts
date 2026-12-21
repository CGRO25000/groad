import { expect, test } from '@playwright/test';
import { gpxFile, openRoutes, SHARED_COORDS, sharePayload, trackProblems } from './support';

const importDialog = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Importer un parcours' });

test.describe('démarrage', () => {
  test('affiche la carte et les commandes sans erreur ni violation de CSP', async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto('/');
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Paramètres' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    await page.getByRole('button', { name: 'Couches cartographiques' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await expect(page.getByRole('heading', { name: 'Sauvegarde', exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe('import', () => {
  test("importe un fichier GPX après confirmation, sans rien enregistrer avant", async ({ page }) => {
    const problems = trackProblems(page);
    const workers: string[] = [];
    page.on('worker', (worker) => workers.push(worker.url()));
    await page.goto('/');
    await openRoutes(page);
    await page.locator('input[type=file]').first().setInputFiles(gpxFile());
    await expect(importDialog(page)).toBeVisible();
    await expect(importDialog(page)).toContainText('Sortie E2E');
    await importDialog(page).getByRole('button', { name: /^Importer \(/ }).click();
    await expect(page.getByText(/importé/)).toBeVisible();
    await expect(importDialog(page)).toBeHidden();
    // La lecture du fichier se fait dans le Web Worker, sous la CSP de production (worker-src 'self').
    expect(workers.some((url) => /compute\.worker/.test(url))).toBe(true);
    expect(problems).toEqual([]);
  });

  test('Échap ferme la boîte de dialogue sans importer', async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await page.locator('input[type=file]').first().setInputFiles(gpxFile());
    await expect(importDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(importDialog(page)).toBeHidden();
    await expect(page.getByText(/importé/)).toHaveCount(0);
  });
});

test.describe('lien de partage', () => {
  test("ouvre un lien #r1=, retire le fragment de l'adresse et propose l'import", async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto(`/#r1=${sharePayload('Col partagé', SHARED_COORDS)}`);
    await expect(importDialog(page)).toBeVisible();
    await expect(importDialog(page)).toContainText('Col partagé');
    expect(new URL(page.url()).hash).toBe('');
    await importDialog(page).getByRole('button', { name: /^Importer \(/ }).click();
    await expect(page.getByText(/importé/)).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('refuse un lien tronqué avec un message clair', async ({ page }) => {
    const payload = sharePayload('Col', SHARED_COORDS);
    await page.goto(`/#r1=${payload.slice(0, payload.length - 12)}`);
    await expect(page.getByText(/Lien tronqué|Lien invalide/)).toBeVisible();
    await expect(importDialog(page)).toBeHidden();
  });
});

test.describe('scanner de QR code', () => {
  test.beforeEach(async ({ page }) => {
    // Remplace la caméra et le détecteur : le test vérifie le parcours dans l'application, pas le matériel.
    await page.addInitScript(() => {
      const w = window as unknown as { __qr: string; BarcodeDetector: unknown };
      w.__qr = '';
      w.BarcodeDetector = class {
        static async getSupportedFormats() {
          return ['qr_code'];
        }
        async detect() {
          return w.__qr ? [{ rawValue: w.__qr }] : [];
        }
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        canvas.getContext('2d')!.fillRect(0, 0, 320, 240);
        return canvas.captureStream(5);
      };
    });
  });

  test("ignore un QR code étranger puis ouvre celui d'un parcours", async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await page.getByRole('button', { name: /Scanner le QR code/ }).click();
    const scanner = page.getByRole('dialog', { name: 'Scanner un QR code' });
    await expect(scanner).toBeVisible();

    await page.evaluate(() => ((window as unknown as { __qr: string }).__qr = 'https://exemple.org/'));
    await expect(scanner.getByText("Ce QR code n'est pas un parcours Groad.")).toBeVisible();
    await expect(importDialog(page)).toBeHidden();

    const url = `https://exemple.org/app/#r1=${sharePayload('Parcours scanné', SHARED_COORDS)}`;
    await page.evaluate((value) => ((window as unknown as { __qr: string }).__qr = value), url);
    await expect(importDialog(page)).toContainText('Parcours scanné');
    await expect(scanner).toBeHidden();
  });

  test('Échap ferme le scanner', async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await page.getByRole('button', { name: /Scanner le QR code/ }).click();
    await expect(page.getByRole('dialog', { name: 'Scanner un QR code' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Scanner un QR code' })).toBeHidden();
  });
});

test.describe('sauvegarde', () => {
  test('écrit un fichier .gz dans un emplacement choisi et note la date', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __saved: { name: string; size: number; head: number[] }[]; showSaveFilePicker: unknown };
      w.__saved = [];
      w.showSaveFilePicker = async (options: { suggestedName: string }) => ({
        name: options.suggestedName,
        createWritable: async () => {
          let blob: Blob | null = null;
          return {
            write: async (data: Blob) => {
              blob = data;
            },
            close: async () => {
              const bytes = new Uint8Array(await blob!.arrayBuffer());
              w.__saved.push({ name: options.suggestedName, size: bytes.length, head: [...bytes.slice(0, 2)] });
            },
          };
        },
      });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await expect(page.getByText('Aucune sauvegarde faite depuis cet appareil.')).toBeVisible();
    await page.getByRole('button', { name: 'Préparer une sauvegarde' }).click();
    await page.getByRole('button', { name: 'Écrire dans un fichier' }).click();
    await expect(page.getByText('Sauvegarde écrite dans votre fichier.')).toBeVisible();
    await expect(page.getByText(/Dernière sauvegarde : /)).toBeVisible();

    const saved = await page.evaluate(() => (window as unknown as { __saved: { name: string; size: number; head: number[] }[] }).__saved);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toMatch(/\.json\.gz$/);
    expect(saved[0].head).toEqual([0x1f, 0x8b]);
    expect(saved[0].size).toBeGreaterThan(40);
  });

  test("rappelle de sauvegarder quand la dernière sauvegarde est ancienne et qu'il y a des données", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('offroad:lastBackup', String(Date.now() - 45 * 86_400_000)));
    await page.goto('/');
    await openRoutes(page);
    await page.locator('input[type=file]').first().setInputFiles(gpxFile());
    await importDialog(page).getByRole('button', { name: /^Importer \(/ }).click();
    await expect(page.getByText(/importé/)).toBeVisible();

    await page.clock.install();
    await page.reload();
    // L'application se charge après l'écran de démarrage : le compte à rebours de 15 s ne commence qu'une fois la carte affichée.
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    await page.clock.fastForward(16_000);
    await expect(page.getByText('Dernière sauvegarde il y a 45 jours.')).toBeVisible();
    await page.getByRole('button', { name: 'Sauvegarder' }).click();
    await expect(page.getByRole('heading', { name: 'Sauvegarde', exact: true })).toBeVisible();
  });
});
