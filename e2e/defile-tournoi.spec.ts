import { expect, test } from '@playwright/test';
import { expectAccessible, open, start, switchTo } from './helpers';

test('défilé : on touche ses préférés dans l’ordre (n°1, n°2…), on valide, l’anime suivant arrive ; passer ; saisons suivantes cachées', async ({ page }) => {
  await start(page, 'Alex');
  await open(page, '/defile');
  const stage = page.locator('.stage');
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText('Dragon Ball Z');
  // Aucune taille à choisir avant.
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(stage.getByText('Touchez vos préférés dans l’ordre : de 1 à 5 persos.')).toBeVisible();
  await expect(stage.getByRole('button', { name: 'Valider', exact: true })).toBeDisabled();
  await expectAccessible(page);

  await stage.getByRole('button', { name: /Gokuu Son/ }).click();
  await stage.getByRole('button', { name: /Vegeta/ }).click();
  await expect(stage.getByRole('button', { name: /Vegeta/ })).toHaveAttribute('aria-pressed', 'true');
  await stage.getByRole('button', { name: /Gohan Son/ }).click();
  await expect(stage.getByText('Top 3 · prochain : n°4')).toBeVisible();
  // Une erreur : toucher Vegeta l'enlève, Gohan remonte n°2.
  await stage.getByRole('button', { name: /Vegeta/ }).click();
  await expect(stage.getByRole('button', { name: /Vegeta/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(stage.getByRole('button', { name: /Gohan Son/ }).locator('.pick-rank')).toHaveText('2');
  await stage.getByRole('button', { name: /Piccolo/ }).click();
  // Rien n'est enregistré avant « Valider » : le top a la taille de la sélection.
  await stage.getByRole('button', { name: 'Valider le top 3' }).click();
  await expect(page.getByText('Top 3 enregistré pour Dragon Ball Z.')).toBeVisible();
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText('One Piece');

  // « Tout enlever », puis un seul choix : top 1.
  await stage.getByRole('button', { name: /Luffy Monkey D\./ }).click();
  await stage.getByRole('button', { name: 'Effacer la sélection' }).click();
  await expect(stage.getByRole('button', { name: /Luffy Monkey D\./ })).toHaveAttribute('aria-pressed', 'false');
  await stage.getByRole('button', { name: /Zoro Roronoa/ }).click();
  await stage.getByRole('button', { name: 'Valider le top 1' }).click();
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText("L'Attaque des Titans");

  // La saison 2 est sautée ; « Passer » mène à JoJo (et ses parties).
  await page.getByRole('button', { name: 'Passer cet anime' }).click();
  await expect(stage.getByRole('heading', { level: 2 })).toHaveText(/^JoJo’s Bizarre Adventure – Parties 1 et 2/);

  // Les tops sont bien enregistrés, dans l'ordre choisi.
  await open(page, '/tops');
  const dbz = page.locator('.anime-top', { hasText: 'Dragon Ball Z' });
  await expect(dbz.locator('.char-row li')).toHaveText([/1\s*Gokuu Son/, /2\s*Gohan Son/, /3\s*Piccolo/]);
  await expect(page.locator('.anime-top', { hasText: 'One Piece' })).toContainText('Zoro Roronoa');
  await expect(page.locator('.anime-top', { hasText: 'One Piece' })).not.toContainText('Luffy');

  // Pour un autre membre, les personnages d'Alex sont marqués pris.
  await switchTo(page, 'Sam');
  await open(page, '/defile');
  const goku = page.locator('.stage').getByRole('button', { name: /Gokuu Son/ });
  await expect(goku).toBeDisabled();
  await expect(goku).toContainText('À Alex');
});

test('défilé : un anime où j’ai déjà un top ou des personnages ne repasse pas', async ({ page }) => {
  await start(page, 'Robin');
  // Robin a déjà un top One Piece, choisi sur la page de l'anime.
  await open(page, '/anime/21');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: /^Prendre \(n°1\) Luffy/ }).click();
  await expect(page.getByText(/Luffy Monkey D\. est à vous !/)).toBeVisible();
  await open(page, '/defile');
  const title = page.locator('.stage').getByRole('heading', { level: 2 });
  await expect(title).toHaveText('Dragon Ball Z');
  await page.getByRole('button', { name: 'Passer cet anime' }).click();
  // One Piece est sauté : on arrive directement sur la suite.
  await expect(title).toHaveText("L'Attaque des Titans");
  await page.locator('.stage').getByRole('button', { name: /Eren Yeager/ }).click();
  await page.locator('.stage').getByRole('button', { name: 'Valider le top 1' }).click();
  await expect(title).toHaveText(/^JoJo’s Bizarre Adventure – Parties 1 et 2/);
  // En revenant : Dragon Ball Z (passé), One Piece et L'Attaque des Titans (faits) ne repassent pas.
  await open(page, '/tops');
  await open(page, '/defile');
  await expect(title).toHaveText(/^JoJo’s Bizarre Adventure – Parties 1 et 2/);
  await expect(page.locator('.stage').getByRole('heading', { level: 2, name: 'One Piece' })).toHaveCount(0);
});

test('tournoi : duels jusqu’au Top, enregistré et visible par la famille', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/tournoi');
  await expect(page.getByText('Il faut au moins 2 personnages')).toBeVisible();

  // 4 personnages via le défilé : Top 3 Dragon Ball Z, puis Top 1 One Piece.
  await open(page, '/defile');
  for (const name of [/Gokuu Son/, /Vegeta/, /Piccolo/]) await page.locator('.stage').getByRole('button', { name }).click();
  await page.locator('.stage').getByRole('button', { name: 'Valider le top 3' }).click();
  await expect(page.locator('.stage').getByRole('heading', { level: 2 })).toHaveText('One Piece');
  await page.locator('.stage').getByRole('button', { name: /Luffy Monkey D\./ }).click();
  await page.locator('.stage').getByRole('button', { name: 'Valider le top 1' }).click();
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
  await expect(stage.getByText('Anime complet · 2 saisons et films · avec le manga')).toBeVisible();
  // Eren est dans les deux saisons et le manga : une seule carte. Ymir n'est que dans le manga.
  await expect(stage.locator('.pick-tile', { hasText: 'Eren Yeager' })).toHaveCount(1);
  await expect(stage.locator('.pick-tile', { hasText: 'Mikasa Ackerman' })).toHaveCount(1);
  await expect(stage.locator('.pick-tile', { hasText: 'Ymir Fritz' })).toHaveCount(1);
  await expectAccessible(page);

  await open(page, '/anime/20958');
  await expect(page.getByText('Cette saison fait partie d’un anime complet')).toBeVisible();
  await page.getByRole('link', { name: /Choisir mes persos sur/ }).click();
  await expect(page.locator('main h1')).toHaveText("L'Attaque des Titans");
  await expect(page.getByText('Anime complet : 2 saisons et films réunis, avec le manga')).toBeVisible();
  await expect(page.locator('.char-card', { hasText: 'Eren Yeager' })).toHaveCount(1);
  await expect(page.locator('.char-card', { hasText: 'Ymir Fritz' })).toHaveCount(1);

  // La page du manga renvoie à l'anime, où ses personnages se choisissent.
  await open(page, '/manga/53390');
  await expect(page.getByText('Les personnages de ce manga se choisissent sur son anime')).toBeVisible();
  await page.getByRole('link', { name: /Choisir mes persos sur/ }).click();
  await expect(page.locator('main h1')).toHaveText("L'Attaque des Titans");
});

test('défilé sans fin : une page déjà toute faite, la suivante se charge toute seule', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/defile');
  const title = page.locator('.stage').getByRole('heading', { level: 2 });
  for (const name of ['Dragon Ball Z', 'One Piece', "L'Attaque des Titans", /Parties 1 et 2/, /Partie 3/, /Partie 4/, /Partie 8/, /Partie 9/]) {
    await expect(title).toHaveText(name);
    await page.getByRole('button', { name: /^Passer ce/ }).click();
  }
  await expect(title).toHaveText('Naruto');
  // En revenant, la première page est déjà toute passée : on arrive directement sur la suite.
  await open(page, '/tops');
  await open(page, '/defile');
  await expect(title).toHaveText('Naruto');
  await expect(page.getByText('Vous avez traité tous les anime chargés')).toHaveCount(0);
});

test('JoJo : une partie après l’autre dans le défilé, toutes réunies sous JoJo dans le profil', async ({ page }) => {
  await start(page, 'Sam');
  await open(page, '/defile');
  const stage = page.locator('.stage');
  const title = stage.getByRole('heading', { level: 2 });
  const valider = stage.getByRole('button', { name: 'Valider le top 1' });
  for (const name of ['Dragon Ball Z', 'One Piece', "L'Attaque des Titans"]) {
    await expect(title).toHaveText(name);
    await page.getByRole('button', { name: 'Passer cet anime' }).click();
  }

  // La liste donne d'abord une saison de la partie 4 : le défilé reprend JoJo dans l'ordre des parties.
  await expect(title).toHaveText('JoJo’s Bizarre Adventure – Parties 1 et 2 : Phantom Blood et Battle Tendency');
  await expect(stage.getByText('JoJo, partie par partie · 1 saison')).toBeVisible();
  await expect(stage.locator('.pick-tile', { hasText: 'Jotaro Kujo' })).toHaveCount(0);
  await stage.getByRole('button', { name: /Jonathan Joestar/ }).click();
  await valider.click();

  await expect(title).toHaveText('JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders');
  await expect(stage.getByText('JoJo, partie par partie · 2 saisons réunies')).toBeVisible();
  await expect(stage.locator('.pick-tile', { hasText: 'Jotaro Kujo' })).toHaveCount(1); // dans les deux saisons
  await expect(stage.locator('.pick-tile', { hasText: 'Iggy' })).toHaveCount(1);
  await expectAccessible(page);
  await stage.getByRole('button', { name: /Jotaro Kujo/ }).click();
  await valider.click();

  await expect(title).toHaveText('JoJo’s Bizarre Adventure – Partie 4 : Diamond is Unbreakable');
  await expect(stage.getByRole('button', { name: /Jotaro Kujo/ })).toContainText('Déjà à vous');
  await stage.getByRole('button', { name: /Josuke Higashikata/ }).click();
  await valider.click();
  // Parties 8 et 9 : seulement en manga (top sur le manga).
  await expect(title).toHaveText('JoJo’s Bizarre Adventure – Partie 8 : JoJolion');
  await expect(stage.getByText('JoJo, partie par partie · manga')).toBeVisible();
  await stage.getByRole('button', { name: /Yasuho Hirose/ }).click();
  await valider.click();
  await expect(title).toHaveText('JoJo’s Bizarre Adventure – Partie 9 : The JOJOLands');
  await page.getByRole('button', { name: /^Passer ce/ }).click();
  // La page suivante d'AniList s'est chargée toute seule.
  await expect(title).toHaveText('Naruto');
  await page.getByRole('button', { name: 'Passer cet anime' }).click();
  await expect(page.getByText('Plus aucun anime dans cette liste.')).toBeVisible();

  // Profil : une seule carte JoJo, une section par partie, dans l'ordre.
  await open(page, '/tops');
  const card = page.locator('.jojo-top');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading', { level: 3 })).toHaveText('JoJo’s Bizarre Adventure');
  await expect(card.locator('.jojo-part-title a')).toHaveText(['Parties 1 et 2 : Phantom Blood et Battle Tendency', 'Partie 3 : Stardust Crusaders', 'Partie 4 : Diamond is Unbreakable', 'Partie 8 : JoJolion']);
  await expect(card.locator('.jojo-part-title a').last()).toHaveAttribute('href', '#/manga/55515');
  await expect(card.locator('.jojo-part').nth(1)).toContainText('Jotaro Kujo');
  await expectAccessible(page);

  // Pareil sur la page de Sam vue par un autre membre.
  await switchTo(page, 'Robin');
  await open(page, '/membre/demo-0002-sam');
  await expect(page.locator('.jojo-top .jojo-part')).toHaveCount(4);

  // Une saison renvoie à sa partie ; la page d'une partie montre les autres.
  await open(page, '/anime/20799');
  await expect(page.getByText(/Cette saison fait partie de JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders/)).toBeVisible();
  await page.getByRole('link', { name: /Choisir mes persos sur JoJo/ }).click();
  await expect(page.locator('main h1')).toHaveText("JoJo's Bizarre Adventure: Stardust Crusaders");
  await expect(page.locator('.part-current')).toHaveText('Partie 3 : Stardust Crusaders');
  await expect(page.locator('.char-card', { hasText: 'Jotaro Kujo' })).toContainText('Pris par Sam');
  await expectAccessible(page);
  const parts = page.getByRole('navigation', { name: 'JoJo, partie par partie' });
  // Les parties 8 et 9 n'existent qu'en manga : elles mènent à la page du manga.
  await expect(parts.getByRole('link', { name: /Partie 9 : The JOJOLands/ })).toHaveAttribute('href', '#/manga/138072');
  await parts.getByRole('link', { name: 'Partie 4 : Diamond is Unbreakable' }).click();
  await expect(page.locator('main h1')).toHaveText("JoJo's Bizarre Adventure: Diamond is Unbreakable");
});

test('ordre des anime : les plus populaires pour tous, au choix seulement pour qui en a le droit', async ({ page }) => {
  // Sam n'a pas le droit : pas de choix, même avec un ordre dans l'adresse.
  await start(page, 'Sam');
  const sorts: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith('https://graphql.anilist.co') && r.method() === 'POST') {
      const v = (r.postDataJSON() as { variables?: { sort?: string[] } }).variables;
      if (v?.sort) sorts.push(v.sort[0]);
    }
  });
  await open(page, '/explorer?tri=SCORE_DESC');
  await expect(page.locator('.media-card').first()).toBeVisible();
  await expect(page.getByLabel('Classement')).toHaveCount(0);
  await open(page, '/defile');
  await page.getByText('Réglages').click();
  await expect(page.getByText('Les anime passent du plus populaire au moins populaire.')).toBeVisible();
  await expect(page.getByLabel('Ordre')).toHaveCount(0);
  expect(sorts.length).toBeGreaterThan(0);
  expect(new Set(sorts)).toEqual(new Set(['POPULARITY_DESC']));

  // Alex a le droit (accordé par l'administrateur) : il choisit.
  await switchTo(page, 'Alex');
  await open(page, '/explorer');
  await expect(page.getByLabel('Classement')).toHaveValue('POPULARITY_DESC');
  await page.getByLabel('Classement').selectOption('SCORE_DESC');
  await expect.poll(() => sorts.includes('SCORE_DESC')).toBe(true);
  await open(page, '/defile');
  await page.getByText('Réglages').click();
  await expect(page.getByLabel('Ordre')).toBeVisible();
});
