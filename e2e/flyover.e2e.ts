import { expect, test } from '@playwright/test';
import { importSampleTrack, trackProblems } from './support';

test.describe('survol 3D accéléré', () => {
  test.describe.configure({ timeout: 90_000 });

  test('déroule le parcours en 3D, se met en pause, accélère et s’arrête', async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Survol 3D accéléré' }).click();

    const bar = page.getByRole('region', { name: 'Survol 3D' });
    await expect(bar).toBeVisible();
    // Le panneau s'efface pour laisser la carte, et la vue 3D s'allume.
    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Naviguer vers une destination' })).toBeHidden();

    const slider = bar.getByRole('slider', { name: 'Position dans le parcours' });
    await expect.poll(async () => Number(await slider.inputValue()), { timeout: 20_000 }).toBeGreaterThan(0);

    await bar.getByRole('button', { name: 'Pause' }).click();
    await expect(bar.getByRole('button', { name: 'Lecture' })).toBeVisible();
    const paused = await slider.inputValue();
    await page.waitForTimeout(600);
    expect(await slider.inputValue()).toBe(paused);

    await bar.getByRole('button', { name: '×120' }).click();
    await expect(bar.getByRole('button', { name: '×120' })).toHaveAttribute('aria-pressed', 'true');
    await expect(bar.getByRole('button', { name: '×60' })).toHaveAttribute('aria-pressed', 'false');

    await slider.fill('1000');
    await expect(bar.getByRole('button', { name: 'Revoir le survol' })).toBeVisible();

    await bar.getByRole('button', { name: 'Arrêter le survol' }).click();
    await expect(bar).toBeHidden();
    await expect(page.getByRole('button', { name: 'Naviguer vers une destination' })).toBeVisible();
    expect(problems).toEqual([]);
  });
});
