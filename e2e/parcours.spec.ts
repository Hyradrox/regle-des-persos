import { expect, test } from '@playwright/test';
import { GAMES } from '../src/domain/games';
import { SCENE } from './anilist-mock';
import { expectAccessible, open, start, switchTo } from './helpers';
import { FANDOM_FILE } from './jeux-mock';

test('top personnages : un personnage choisi n’est plus disponible pour les autres', async ({ page }) => {
  const stats = await start(page, 'Alex');
  await page.getByPlaceholder(/Chercher un anime/).fill('dragon');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await page.getByRole('link', { name: 'Dragon Ball Z' }).click();
  await expect(page.locator('main h1')).toHaveText('Dragon Ball Z');
  await expect(page.getByRole('region', { name: 'Présentation' })).toContainText('série télévisée d’animation japonaise');
  await page.getByText('Résumé détaillé (en anglais)').click();
  await expect(page.getByRole('link', { name: /Traduire en français avec Google Traduction/ })).toHaveAttribute('href', /translate\.google\.com/);

  // Pas de taille à choisir avant : le premier pris est n°1 (top 1), le suivant agrandit le top.
  await expect(page.getByText('Prenez un personnage ci-dessous : il devient votre n°1.')).toBeVisible();
  await page.getByRole('button', { name: 'Prendre (n°1) Gokuu Son' }).click();
  await expect(page.getByText('Gokuu Son est à vous !')).toBeVisible();
  await expect(page.locator('#top-1')).toBeChecked();
  await page.getByRole('button', { name: 'Prendre (n°2) Vegeta' }).click();
  await expect(page.locator('.slot').nth(1)).toContainText('Vegeta');
  await expect(page.locator('#top-2')).toBeChecked();
  // Monter Vegeta en n°1.
  await page.getByRole('button', { name: 'Monter Vegeta' }).click();
  await expect(page.locator('.slot').first()).toContainText('Vegeta');
  await expectAccessible(page);

  await switchTo(page, 'Sam');
  await open(page, '/anime/813');
  const goku = page.locator('.char-card', { hasText: 'Gokuu Son' });
  await expect(goku).toContainText('Pris par Alex');
  await expect(goku.getByRole('link', { name: /Le défier/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Les tops de la famille' })).toContainText('Vegeta');
  await page.getByRole('button', { name: 'Prendre (n°1) Piccolo' }).click();
  await expect(page.locator('.char-card', { hasText: 'Piccolo' })).toContainText('À vous : n°1');
  // Top 4 choisi à la main : deux places de plus.
  await page.locator('label[for="top-4"]').click();
  await expect(page.getByText('Top 4 pour Dragon Ball Z.')).toBeVisible();
  await expect(page.locator('.slot')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Prendre (n°2) Gohan Son' })).toBeEnabled();
  // Données d'AniList en cache : la deuxième visite de l'anime ne refait pas les requêtes.
  expect(stats.requests).toBeLessThanOrEqual(4);
});

test('duel complet : la roue tire un jeu, le gagnant prend le personnage du perdant', async ({ page }) => {
  await start(page, 'Alex');
  await open(page, '/anime/813');
  await page.locator('label[for="top-3"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Gokuu Son' }).click();
  await expect(page.locator('.slot').first()).toContainText('Gokuu Son');

  await switchTo(page, 'Sam');
  await open(page, '/anime/813');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Vegeta' }).click();
  await expect(page.locator('.slot').first()).toContainText('Vegeta');
  // Sam veut Goku : il le défie depuis la fiche du personnage.
  await page.locator('.char-card', { hasText: 'Gokuu Son' }).getByRole('link', { name: /Le défier/ }).click();
  await expect(page.locator('main h1')).toHaveText('Lancer un défi');
  await expect(page.getByLabel('1. Adversaire')).toHaveValue('demo-0001-alex');
  await page.locator('label[for="mise-913"]').click();
  await expect(page.locator('#cible-246')).toBeChecked();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Envoyer le défi' }).click();
  await expect(page.locator('main h1')).toHaveText('Duel : Sam contre Alex');
  await expect(page.getByText('En attente de la réponse de Alex.')).toBeVisible();

  await switchTo(page, 'Alex');
  await expect(page.getByRole('region', { name: 'À vous de jouer' })).toContainText('vous défie');
  await page.getByRole('region', { name: 'À vous de jouer' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'Accepter et lancer la roue' }).click();
  const caption = page.locator('.wheel figcaption');
  await expect(caption).toContainText(new RegExp(GAMES.map((g) => g.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')));
  await expect(page.getByText(/Jouez une partie de/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Sam a gagné' }).click();
  await expect(page.getByText('Vous avez déclaré que Sam a gagné.')).toBeVisible();

  await switchTo(page, 'Sam');
  await open(page, '/duels');
  await page.getByRole('region', { name: 'À vous de jouer' }).getByRole('link').first().click();
  await expect(page.getByText(/dit que Sam a gagné/)).toBeVisible();
  await page.getByRole('button', { name: 'Oui, Sam a gagné' }).click();
  await expect(page.getByText(/a gagné.*et récupère/)).toContainText('Gokuu Son');

  // Goku est maintenant à Sam (son top 1 est pris par Vegeta : Goku attend en réserve).
  await open(page, '/tops');
  await expect(page.locator('.reserve')).toContainText('Gokuu Son');
  await open(page, '/anime/813');
  await page.locator('label[for="top-3"]').click();
  await page.getByRole('button', { name: 'Placer n°2' }).click();
  await expect(page.locator('.slot').nth(1)).toContainText('Gokuu Son');
  await open(page, '/duels');
  await expect(page.getByRole('region', { name: 'Classement' })).toContainText('1 victoire');
});

test('tops 10 : ajouter, classer, retirer ; liste vu / lu', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/tops?onglet=top10');
  const picker = page.getByRole('region', { name: /Ajouter \(place n°1\)/ });
  await picker.getByRole('searchbox').fill('one piece');
  await picker.getByRole('button', { name: 'Ajouter ONE PIECE' }).click();
  await page.getByRole('region', { name: /Ajouter \(place n°2\)/ }).getByRole('searchbox').fill('attack');
  // Titre français (Wikidata) à la place du titre anglais d'AniList.
  await page.getByRole('button', { name: "Ajouter L'Attaque des Titans" }).click();
  await expect(page.locator('.ranking li')).toHaveCount(2);
  await page.getByRole('button', { name: "Monter L'Attaque des Titans" }).click();
  await expect(page.locator('.ranking li').first()).toContainText("L'Attaque des Titans");
  await page.getByRole('button', { name: 'Retirer ONE PIECE' }).click();
  await expect(page.locator('.ranking li')).toHaveCount(1);

  // Top 10 manga : un anime n'y est pas proposé, un manga oui.
  await page.getByRole('button', { name: /Top 10 manga/ }).click();
  // Attendre que la liste affichée ait changé avant de taper (sinon le texte est saisi dans l'ancienne).
  await expect(page.getByRole('heading', { level: 2, name: 'Top 10 manga' })).toBeVisible();
  await expect(page.locator('.ranking li')).toHaveCount(0);
  await page.getByRole('region', { name: /Ajouter \(place n°1\)/ }).getByRole('searchbox').fill('berserk');
  await page.getByRole('button', { name: 'Ajouter Berserk' }).click();
  await expect(page.locator('.ranking li')).toContainText('Berserk');

  // Depuis la fiche d'un manga : ma liste (lu, note) et Top 10 tout confondu.
  await open(page, '/manga/30002');
  await page.getByLabel('Statut').selectOption('termine');
  await expect(page.getByText('Ajouté à votre liste.')).toBeVisible();
  await page.getByLabel('Ma note').selectOption('10');
  await page.getByLabel('Ajouter à').selectOption('all');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('Ajouté à votre Top 10 tout confondu (n°1).')).toBeVisible();

  await open(page, '/liste');
  await expect(page.locator('main .page-subtitle')).toHaveText('0 anime vu, 1 manga lu');
  await expect(page.locator('.library')).toContainText('Berserk');
  await expectAccessible(page);

  // La famille voit les listes de Charlie.
  await open(page, '/membre/demo-0003-charlie?onglet=top10');
  await expect(page.getByRole('heading', { name: 'Top 10 tout confondu' })).toBeVisible();
});

test('profil : pseudo et avatar visibles par la famille', async ({ page }) => {
  await start(page, 'Robin');
  await open(page, '/anime/21');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Luffy Monkey D.' }).click();
  await open(page, '/profil');
  await page.getByLabel('Nom affiché pour la famille').fill('Robin le pirate');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Pseudo enregistré.')).toBeVisible();
  const avatar = page.getByRole('region', { name: 'Avatar' });
  await avatar.getByRole('button', { name: 'Luffy Monkey D.', exact: true }).click();
  await expect(avatar.getByRole('button', { name: 'Luffy Monkey D.', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await open(page, '/famille');
  await expect(page.locator('.member-card', { hasText: 'Robin le pirate' })).toContainText('1 personnage');
});

test('profil : avatar recadré, bannière et menu avec ses personnages, vus par la famille', async ({ page }) => {
  await start(page, 'Robin');
  await open(page, '/anime/21');
  await page.locator('label[for="top-3"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Luffy Monkey D.' }).click();
  await page.getByRole('button', { name: 'Prendre (n°2) Zoro Roronoa' }).click();
  await expect(page.getByText('Zoro Roronoa est à vous !')).toBeVisible();

  await open(page, '/profil');
  await page.getByRole('region', { name: 'Avatar' }).getByRole('button', { name: 'Luffy Monkey D.', exact: true }).click();
  await expect(page.getByText('Luffy Monkey D. est votre avatar.')).toBeVisible();

  // Recadrer : zoom et point visé, puis enregistrer.
  const frame = page.getByRole('region', { name: 'Recadrer mon avatar' });
  await expect(frame.getByRole('button', { name: 'Enregistrer le cadrage' })).toBeDisabled();
  await frame.getByLabel(/Zoom/).fill('180');
  await frame.getByLabel(/Haut ↕ bas/).fill('25');
  await frame.getByRole('button', { name: 'Enregistrer le cadrage' }).click();
  await expect(page.getByText('Cadrage enregistré.')).toBeVisible();
  await expect(page.locator('.topbar .avatar-photo img')).toHaveAttribute('style', /scale\(1\.8\)/);

  // Bannière : un de ses personnages, placé plus bas.
  const banner = page.getByRole('region', { name: 'Bannière' });
  await banner.getByRole('button', { name: /Zoro Roronoa/ }).click();
  await banner.getByLabel(/Haut ↕ bas/).fill('60');
  await banner.getByRole('button', { name: 'Enregistrer la bannière' }).click();
  await expect(page.getByText('Bannière enregistrée.')).toBeVisible();
  await expect(page.locator('main > .profile-banner img')).toHaveAttribute('style', /50% 60%/);

  // Menu : Luffy à la place de l'icône du Défilé, puis le reste rempli automatiquement.
  const menu = page.getByRole('region', { name: 'Icônes du menu' });
  await menu.getByLabel('Défilé').selectOption({ label: 'Luffy Monkey D.' });
  await menu.getByRole('button', { name: 'Enregistrer mon menu' }).click();
  await expect(page.getByText('Menu enregistré.')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('link', { name: 'Défilé' }).locator('img.section-pic')).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Duels' }).locator('img.section-pic')).toHaveCount(0);
  await menu.getByRole('button', { name: 'Remplir avec mes personnages' }).click();
  await menu.getByRole('button', { name: 'Enregistrer mon menu' }).click();
  await expect(nav.getByRole('link', { name: 'Duels' }).locator('img.section-pic')).toHaveCount(1);
  await expectAccessible(page);

  await open(page, '/');
  await expect(page.locator('.hero-banner img')).toHaveCount(1);
  await expect(page.locator('.play-btn img.play-pic')).toHaveCount(2);

  // La famille voit la bannière et l'avatar recadré.
  await switchTo(page, 'Sam');
  await open(page, '/membre/demo-0004-robin');
  await expect(page.locator('.profile-banner img')).toHaveCount(1);
  await expect(page.locator('.member-head .avatar-photo img')).toHaveAttribute('style', /scale\(1\.8\)/);
  // …mais pas son menu : celui de Sam garde ses icônes.
  await expect(page.getByRole('navigation', { name: 'Navigation principale' }).locator('img.section-pic')).toHaveCount(0);
});

test('profil : thème d’après un personnage, autres images pour l’avatar, scène d’épisode en bannière', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/anime/21');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Luffy Monkey D.' }).click();
  await expect(page.getByText('Luffy Monkey D. est à vous !')).toBeVisible();
  await open(page, '/profil');

  // Thème : Luffy en fond, et l'application prend sa couleur (orange, teinte ≈ 20°).
  const theme = page.getByRole('region', { name: 'Mon thème' });
  await theme.getByRole('button', { name: /Luffy Monkey D\./ }).click();
  await expect(page.getByText('Luffy Monkey D. donne ses couleurs à l’application.')).toBeVisible();
  await expect(page.locator('.theme-backdrop img')).toHaveAttribute('src', /character\/large\/40\.png$/);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--primary'))).toMatch(/^hsl\((19|20|21|22) /);
  await expectAccessible(page);
  await open(page, '/menu');
  await expect(page.locator('.theme-backdrop img')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))).not.toBe('');

  // Avatar : d'autres images de Luffy (la couverture de One Piece), à recadrer ensuite.
  await open(page, '/profil');
  const avatar = page.getByRole('region', { name: 'Avatar' });
  await avatar.getByRole('button', { name: 'Luffy Monkey D.', exact: true }).click();
  await avatar.getByRole('button', { name: 'Couverture de ONE PIECE' }).click();
  await expect(page.getByText('Image choisie : recadrez-la ci-dessous.')).toBeVisible();
  await expect(page.locator('.topbar .avatar-photo img')).toHaveAttribute('src', /bx21-xl\.png$/);
  await expect(page.getByRole('region', { name: 'Recadrer mon avatar' })).toBeVisible();

  // Bannière liée à Luffy : une scène d'un épisode de One Piece.
  const banner = page.getByRole('region', { name: 'Bannière' });
  await banner.getByLabel('Personnage').selectOption({ label: 'Luffy Monkey D.' });
  await expect(banner.getByRole('button', { name: 'Bannière de ONE PIECE' })).toBeVisible();
  await banner.getByText('ONE PIECE (2)').click();
  await banner.getByRole('button', { name: /Scène 1 de ONE PIECE/ }).click();
  await banner.getByRole('button', { name: 'Enregistrer la bannière' }).click();
  await expect(page.getByText('Bannière enregistrée.')).toBeVisible();
  await expect(page.locator('main > .profile-banner img')).toHaveAttribute('src', SCENE(1));
  await expectAccessible(page);

  // Retour aux couleurs d'origine.
  await theme.getByRole('button', { name: /D’origine/ }).click();
  await expect(page.locator('.theme-backdrop')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--primary'))).toBe('');
});

test('profil : images du wiki de fans pour l’avatar (portrait d’abord) et la bannière (scènes larges d’abord)', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/anime/21');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Luffy Monkey D.' }).click();
  await expect(page.getByText('Luffy Monkey D. est à vous !')).toBeVisible();
  await open(page, '/profil');

  // Avatar : le wiki One Piece (deviné d'après le titre) ; icône et image trop petite écartées.
  const avatar = page.getByRole('region', { name: 'Avatar' });
  await avatar.getByRole('button', { name: 'Luffy Monkey D.', exact: true }).click();
  await expect(avatar.getByRole('heading', { name: 'Wiki de fans (2 images)' })).toBeVisible();
  await expect(avatar.getByRole('link', { name: 'Monkey D. Luffy (nouvel onglet)' })).toHaveAttribute('href', 'https://onepiece.fandom.com/wiki/Monkey_D._Luffy');
  await avatar.getByRole('button', { name: 'Image 1 de Luffy Monkey D. (wiki de fans)' }).click();
  await expect(page.getByText('Image choisie : recadrez-la ci-dessous.')).toBeVisible();
  await expect(page.locator('.topbar .avatar-photo img')).toHaveAttribute('src', FANDOM_FILE('Luffy_Infobox.png'));
  await expectAccessible(page);

  // Bannière : la scène large d'abord, en grand (1 200 px).
  const banner = page.getByRole('region', { name: 'Bannière' });
  await banner.getByLabel('Personnage').selectOption({ label: 'Luffy Monkey D.' });
  await banner.getByRole('button', { name: 'Image 1 de Luffy Monkey D. (wiki de fans)' }).click();
  await banner.getByRole('button', { name: 'Enregistrer la bannière' }).click();
  await expect(page.getByText('Bannière enregistrée.')).toBeVisible();
  await expect(page.locator('main > .profile-banner img')).toHaveAttribute('src', FANDOM_FILE('Gear_5_Scene.png', 1200));
});

test('profil : fond réglable, personnage dans le menu, aperçu de sa page comme la famille', async ({ page }) => {
  await start(page, 'Charlie');
  await open(page, '/anime/21');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Luffy Monkey D.' }).click();
  await expect(page.getByText('Luffy Monkey D. est à vous !')).toBeVisible();
  await open(page, '/profil');
  const theme = page.getByRole('region', { name: 'Mon thème' });
  await theme.getByRole('button', { name: 'Luffy Monkey D.', exact: true }).click();
  await expect(page.locator('.theme-backdrop.level-1 img')).toHaveCount(1);
  // Le personnage est aussi dans le menu de gauche (affiché sur ordinateur).
  await expect(page.locator('nav.tabbar-themed .side-character img')).toHaveAttribute('src', /character\/large\/40\.png$/);

  // Fond marqué, avec la bannière de One Piece (en haut de la page, sur toute la largeur).
  await theme.locator('label[for="fond-2"]').click();
  await expect(page.getByText('Fond marqué.')).toBeVisible();
  await theme.getByText('Une image liée à Luffy Monkey D.').click();
  await theme.getByRole('button', { name: 'Bannière de ONE PIECE' }).click();
  await expect(page.getByText('Image du fond enregistrée.')).toBeVisible();
  await expect(page.locator('.theme-backdrop.level-2.is-wide img')).toHaveAttribute('src', /21-banner\.jpg$/);

  // Aperçu : la page de Charlie comme la voit la famille, avec son thème.
  await page.getByRole('link', { name: 'Voir mon profil comme la famille' }).click();
  await expect(page.locator('main h1')).toHaveText('Charlie');
  await expect(page.getByText('votre page telle que la famille la voit')).toBeVisible();
  await expect(page.locator('.theme-backdrop.is-wide img')).toHaveCount(1);
  await expectAccessible(page);
  await page.getByRole('link', { name: /Tops 10/ }).click();
  await expect(page).toHaveURL(/apercu=1/);
  await page.getByRole('link', { name: 'Revenir à mon profil' }).click();
  await expect(page.locator('main h1')).toHaveText('Mon profil');

  // Robin voit le thème de Charlie sur sa page, et garde ses propres couleurs ailleurs.
  await switchTo(page, 'Robin');
  await open(page, '/membre/demo-0003-charlie');
  await expect(page.locator('.theme-backdrop img')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--primary'))).not.toBe('');
  await open(page, '/tops');
  await expect(page.locator('.theme-backdrop')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--primary'))).toBe('');
});
