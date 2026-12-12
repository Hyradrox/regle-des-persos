import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { mockAniList } from './anilist-mock';
import { mockJeux } from './jeux-mock';

/** Démarre en mode démo, AniList simulé, connecté en tant que `name`. */
export async function start(page: Page, name = 'Alex') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const stats = await mockAniList(page);
  await mockJeux(page);
  await page.goto('./');
  await page.getByRole('button', { name: `Entrer en tant que ${name}` }).click();
  await expect(page.locator('main h1')).toHaveText(`Bonjour ${name}`);
  return stats;
}

/** Change de membre (déconnexion puis connexion). */
export async function switchTo(page: Page, name: string) {
  await open(page, '/profil');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await page.getByRole('button', { name: `Entrer en tant que ${name}` }).click();
  await expect(page.locator('main h1')).toHaveText(`Bonjour ${name}`);
}

export async function open(page: Page, path: string) {
  await page.goto(`./#${path}`);
  await expect(page.locator('main h1')).toHaveCount(1);
}

export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id} : ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')})`)).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Change le sujet de l'application (sur l'accueil). */
export async function chooseUniverse(page: Page, label: 'Anime & manga' | 'Jeux vidéo' | 'Pokémon') {
  await open(page, '/');
  const sujets = page.locator('main').getByRole('group', { name: 'Sujet de l’application' });
  await sujets.getByRole('button', { name: label }).click();
  await expect(sujets.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
}
