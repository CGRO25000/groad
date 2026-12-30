import { expect, test, type Page } from '@playwright/test';
import { importRoutes, openRoutes, TRIP_STAGES } from './support';

// Tailles d'écran courantes (px CSS) : petits Android, iPhone, Pixel, grands téléphones, paysage et tablette.
const SCREENS = [
  { name: '320×568 (petit)', width: 320, height: 568 },
  { name: '360×640', width: 360, height: 640 },
  { name: '360×800', width: 360, height: 800 },
  { name: '390×844', width: 390, height: 844 },
  { name: '412×915', width: 412, height: 915 },
  { name: '430×932', width: 430, height: 932 },
  { name: '800×360 (paysage)', width: 800, height: 360 },
  { name: '768×1024 (tablette)', width: 768, height: 1024 },
];

// Éléments qui sortent de l'écran sur la largeur, hors listes volontairement défilantes.
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = window.innerWidth;
    const found: string[] = [];
    if (document.documentElement.scrollWidth > width + 1) found.push(`la page défile horizontalement (${document.documentElement.scrollWidth} > ${width})`);
    const scrolls = (el: Element) => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowX;
        if (overflow === 'auto' || overflow === 'scroll') return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=switch], h1, h2')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden' || el.closest('.maplibregl-ctrl, [aria-hidden="true"], .sr-only')) continue;
      if (scrolls(el)) continue;
      if (r.left < -1 || r.right > width + 1) {
        found.push(`« ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40)} » dépasse (${Math.round(r.left)} à ${Math.round(r.right)} sur ${width})`);
      }
    }
    return found;
  });
}

test.describe('même affichage sur tous les téléphones', () => {
  test.skip(({ isMobile }) => isMobile, 'Les tailles sont forcées une à une sur le projet bureau.');

  for (const screen of SCREENS) {
    test(`rien ne déborde sur ${screen.name}`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: screen.height });
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
      expect(await overflowing(page)).toEqual([]);
      // La barre d'actions tient en entier : elle ne doit pas avoir à défiler.
      const dock = page.getByRole('navigation', { name: 'Parcours' });
      expect(await dock.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

      await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
      await expect(page.getByRole('region', { name: 'Naviguer' })).toBeVisible();
      expect(await overflowing(page)).toEqual([]);
      await page.getByRole('region', { name: 'Naviguer' }).getByRole('button', { name: 'Fermer' }).click();

      await openRoutes(page);
      await expect(page.getByRole('dialog').first()).toBeVisible();
      expect(await overflowing(page)).toEqual([]);
    });

    test(`les panneaux tiennent sur ${screen.name}`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: screen.height });
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
      for (const name of ['Paramètres', 'Outils', 'Voyages']) {
        await page.getByRole('button', { name, exact: true }).click();
        await expect(page.getByRole('dialog', { name: new RegExp(`^${name}`) })).toBeVisible();
        expect(await overflowing(page), name).toEqual([]);
        if (name === 'Outils') {
          await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Suivi en direct/ }).click();
          await expect(page.getByRole('dialog', { name: 'Suivi en direct' })).toBeVisible();
          expect(await overflowing(page), 'Suivi en direct').toEqual([]);
        }
        await page.getByRole('button', { name: 'Fermer', exact: true }).click();
      }
    });
  }

  test('un parcours importé s’affiche sans débordement sur un petit écran', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await importRoutes(page, [TRIP_STAGES[0]]);
    await openRoutes(page);
    await expect(page.getByText('Jura nord').first()).toBeVisible();
    expect(await overflowing(page)).toEqual([]);
  });

  test('la taille de base ne dépend pas du réglage de police du téléphone', async ({ page }) => {
    // Android multiplie la taille de texte par défaut du navigateur : on la grossit de moitié pour le simuler.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');
    await cdp.send('Page.setFontSizes' as never, { fontSizes: { standard: 24, fixed: 13 } } as never);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('16px');
    expect(await page.evaluate(() => document.documentElement.dataset.textSize)).toBe('standard');
    // Le bouton de la barre d'actions garde sa taille prévue (3,25 rem).
    const box = await page.getByRole('button', { name: 'Mes parcours' }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(52);
    expect(box!.height).toBeLessThan(60);
  });

  test('« Suivre la taille de texte du téléphone » rend la taille du système', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { systemTextSize: true }, version: 4 })));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');
    await cdp.send('Page.setFontSizes' as never, { fontSizes: { standard: 24, fixed: 13 } } as never);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.textSize)).toBe('system');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('24px');
  });

  test('le réglage se trouve dans Paramètres › Ergonomie', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Paramètres' }).click();
    const panel = page.getByRole('dialog', { name: 'Paramètres' });
    const toggle = panel.getByRole('switch', { name: /Suivre la taille de texte du téléphone/ });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.textSize)).toBe('system');
    await toggle.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.textSize)).toBe('standard');
  });
});

test.describe('pages de suivi sur petit écran', () => {
  test.skip(({ isMobile }) => isMobile, 'Les tailles sont forcées une à une sur le projet bureau.');

  for (const screen of SCREENS.slice(0, 3)) {
    test(`la page de position tient sur ${screen.name}`, async ({ page }) => {
      await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
      await page.setViewportSize({ width: screen.width, height: screen.height });
      await page.goto(`/live.html#pos=47.1368,7.2476,8,${Math.round(Date.now() / 1000)}&n=${encodeURIComponent('Un prénom assez long pour tester')}`);
      await expect(page.getByRole('heading', { name: /Position de/ })).toBeVisible();
      expect(await overflowing(page)).toEqual([]);
    });
  }
});
