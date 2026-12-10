import { expect, test } from '@playwright/test';
import { expectAccessible, open, start, switchTo } from './helpers';

test('défilé : top complet enregistré tout seul, anime suivant, passer, saisons suivantes cachées', async ({ page }) => {
  await start(page, 'Alex');
  await open(page, '/defile');
  const stage = page.locator('.stage');
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText('Dragon Ball Z');
  await expect(page.locator('#defile-3')).toBeChecked();
  await expectAccessible(page);

  await stage.getByRole('button', { name: /Gokuu Son/ }).click();
  await stage.getByRole('button', { name: /Vegeta/ }).click();
  await expect(stage.getByRole('button', { name: /Vegeta/ })).toHaveAttribute('aria-pressed', 'true');
  await stage.getByRole('button', { name: /Gohan Son/ }).click();
  // Top 3 complet : enregistré automatiquement, puis l'anime suivant arrive.
  await expect(page.getByText('Top 3 enregistré pour Dragon Ball Z (3 persos).')).toBeVisible();
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText('One Piece');

  // Top 1 pour la suite : un seul choix suffit.
  await page.locator('label[for="defile-1"]').click();
  await stage.getByRole('button', { name: /Zoro Roronoa/ }).click();
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText("L'Attaque des Titans");

  // La saison 2 est sautée ; « Passer » mène au bout de la liste.
  await page.getByRole('button', { name: 'Passer cet anime' }).click();
  await expect(page.getByText('Plus aucun anime dans cette liste.')).toBeVisible();

  // Les tops sont bien enregistrés, dans l'ordre choisi.
  await open(page, '/tops');
  const dbz = page.locator('.anime-top', { hasText: 'Dragon Ball Z' });
  await expect(dbz.locator('.char-row li')).toHaveText([/1\s*Gokuu Son/, /2\s*Vegeta/, /3\s*Gohan Son/]);
  await expect(page.locator('.anime-top', { hasText: 'One Piece' })).toContainText('Zoro Roronoa');

  // Pour un autre membre, les personnages d'Alex sont marqués pris.
  await switchTo(page, 'Sam');
  await open(page, '/defile');
  const goku = page.locator('.stage').getByRole('button', { name: /Gokuu Son/ });
  await expect(goku).toBeDisabled();
  await expect(goku).toContainText('À Alex');
});

test('tournoi : duels jusqu’au Top, enregistré et visible par la famille', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/tournoi');
  await expect(page.getByText('Il faut au moins 2 personnages')).toBeVisible();

  // 4 personnages via le défilé : Top 3 Dragon Ball Z, puis Top 1 One Piece.
  await open(page, '/defile');
  for (const name of [/Gokuu Son/, /Vegeta/, /Piccolo/]) await page.locator('.stage').getByRole('button', { name }).click();
  await expect(page.locator('.stage').getByRole('heading', { level: 2 })).toHaveText('One Piece');
  await page.locator('label[for="defile-1"]').click();
  await page.locator('.stage').getByRole('button', { name: /Luffy Monkey D\./ }).click();
  await expect(page.locator('.stage').getByRole('heading', { level: 2 })).toHaveText("L'Attaque des Titans");

  await open(page, '/tournoi');
  await expect(page.getByText(/Vous avez 4 personnages/)).toBeVisible();
  await page.getByRole('button', { name: 'Commencer le tournoi' }).click();
  await expect(page.locator('.round-label')).toHaveText('Demi-finale');
  await expectAccessible(page);

  // Toujours choisir celui de gauche ; annuler une fois pour vérifier.
  const first = await page.locator('.fighter-name').first().innerText();
  await page.locator('.fighter').first().click();
  await page.getByRole('button', { name: 'Annuler le dernier choix' }).click();
  await expect(page.locator('.fighter-name').first()).toHaveText(first);
  for (let i = 0; i < 12 && (await page.locator('.fighter').count()) > 0; i += 1) {
    await page.locator('.fighter').first().click();
  }
  await expect(page.getByRole('heading', { name: /Mon Top 4 de tous les temps/ })).toBeVisible();
  await expect(page.locator('.top-chars li')).toHaveCount(4);
  await expect(page.getByText('Votre Top 10 de tous les temps est enregistré !')).toBeVisible();
  await expect(page.getByText('Enregistré dans votre profil')).toBeVisible();

  await open(page, '/tops');
  await expect(page.getByRole('region', { name: 'Mon Top 10 de tous les temps' }).locator('.top-chars li')).toHaveCount(4);
  await switchTo(page, 'Robin');
  await open(page, '/membre/demo-0003-charlie');
  await expect(page.getByRole('region', { name: 'Top 10 de tous les temps' }).locator('.top-chars li')).toHaveCount(4);
});

test('menu (téléphone) : toutes les sections', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'menu de la barre du bas, sur téléphone');
  await start(page, 'Alex');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Menu' }).click();
  await expect(page.locator('main h1')).toHaveText('Menu');
  for (const label of ['Défilé', 'Tournoi', 'Explorer', 'Mes tops', 'Ma liste', 'Duels', 'Famille', 'Mon profil']) {
    await expect(page.locator('.menu-card', { hasText: label }).first()).toBeVisible();
  }
  await page.locator('.menu-card', { hasText: 'Tournoi' }).click();
  await expect(page.locator('main h1')).toHaveText('Tournoi');
  await expect(nav.getByRole('link', { name: 'Menu' })).toHaveAttribute('aria-current', 'page');
});

test('anime complet : saisons réunies, personnages fusionnés, une saison renvoie à l’anime complet', async ({ page }) => {
  await start(page, 'Robin');
  await open(page, '/defile');
  await page.getByRole('button', { name: 'Passer cet anime' }).click(); // Dragon Ball Z
  await page.getByRole('button', { name: 'Passer cet anime' }).click(); // One Piece
  const stage = page.locator('.stage');
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText("L'Attaque des Titans");
  await expect(stage.getByText('Anime complet · 2 saisons et films')).toBeVisible();
  // Eren est dans les deux saisons : une seule carte.
  await expect(stage.locator('.pick-tile', { hasText: 'Eren Yeager' })).toHaveCount(1);
  await expect(stage.locator('.pick-tile', { hasText: 'Mikasa Ackerman' })).toHaveCount(1);
  await expectAccessible(page);

  await open(page, '/anime/20958');
  await expect(page.getByText('Cette saison fait partie d’un anime complet')).toBeVisible();
  await page.getByRole('link', { name: /Choisir mes persos sur/ }).click();
  await expect(page.locator('main h1')).toHaveText("L'Attaque des Titans");
  await expect(page.getByText('Anime complet : 2 saisons et films réunis')).toBeVisible();
  await expect(page.locator('.char-card', { hasText: 'Eren Yeager' })).toHaveCount(1);
});
