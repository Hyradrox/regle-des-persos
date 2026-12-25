/** Manga ouverts : Gantz, JoJolion et The JOJOLands ont leur propre top, sur la page du manga. */
import { expect, test } from '@playwright/test';
import { expectAccessible, open, start, switchTo } from './helpers';

test('Gantz : l’anime renvoie au manga ; le top s’y fait avec les personnages de l’anime', async ({ page }) => {
  await start(page, 'Alex');
  await open(page, '/anime/384');
  await expect(page.locator('main h1')).toHaveText('Gantz');
  await expect(page.getByText(/Les personnages de Gantz se choisissent sur le manga/)).toBeVisible();
  await page.getByRole('link', { name: 'Choisir mes persos sur le manga Gantz' }).click();
  await expect(page).toHaveURL(/#\/manga\/30564/);
  await expect(page.locator('main h1')).toHaveText('Gantz');
  await expect(page.getByRole('group', { name: 'Taille de mon top pour ce manga' })).toBeVisible();
  // Kei Kurono (dans l'anime et le manga) n'apparaît qu'une fois.
  await expect(page.locator('.char-card', { hasText: 'Kei Kurono' })).toHaveCount(1);
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Masaru Kato' }).click();
  await expect(page.getByText('Masaru Kato est à vous !')).toBeVisible();
  await expectAccessible(page);

  await open(page, '/tops');
  await expect(page.locator('.anime-top', { hasText: 'Gantz' })).toContainText('Masaru Kato');
  await switchTo(page, 'Sam');
  await open(page, '/manga/30564');
  await expect(page.locator('.char-card', { hasText: 'Masaru Kato' })).toContainText('Pris par Alex');
});

test('JoJolion (partie 8) : top sur le manga, dans la liste des parties de JoJo', async ({ page }) => {
  await start(page, 'Robin');
  await open(page, '/manga/55515');
  await expect(page.locator('main h1')).toHaveText('JoJolion');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Yasuho Hirose' }).click();
  await expect(page.getByText('Yasuho Hirose est à vous !')).toBeVisible();
  await expectAccessible(page);
});
