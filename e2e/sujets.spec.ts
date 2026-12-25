/** Les trois sujets : anime et manga, jeux vidéo (Wikidata simulé), Pokémon (données PokéAPI). */
import { expect, test } from '@playwright/test';
import { chooseUniverse, expectAccessible, open, start, switchTo } from './helpers';
import { BOTW, DEFILE_GAMES, FANDOM_GANON, SNAPSHOT } from './jeux-mock';

test('jeux vidéo : le sujet change l’accueil et l’explorer ; les persos d’un jeu se réservent comme ceux d’un anime', async ({ page }) => {
  await start(page, 'Alex');
  await chooseUniverse(page, 'Jeux vidéo');
  await expect(page.locator('.hero')).toContainText('Jeux vidéo');
  await expect(page.getByPlaceholder(/Chercher un jeu/)).toBeVisible();
  await open(page, '/explorer');
  // Les plus connus d'abord (la liste des jeux connus), puis la recherche (Wikidata).
  await expect(page.locator('.media-card').first()).toContainText(SNAPSHOT[0][1]);
  await expectAccessible(page);
  await page.getByLabel('Titre').fill('Zelda');
  await page.getByRole('link', { name: /The Legend of Zelda: Breath of the Wild/ }).click();
  await expect(page.locator('main h1')).toHaveText('The Legend of Zelda: Breath of the Wild');
  await expect(page.getByText('Par Nintendo')).toBeVisible();
  await expect(page.getByText('Breath of the Wild est un jeu d’action-aventure.')).toBeVisible();
  // Ganon n'a pas d'image sur Wikipédia : celle du wiki de fans du jeu.
  await expect(page.locator('.char-card', { hasText: 'Ganon' }).locator('img').first()).toHaveAttribute('src', FANDOM_GANON);
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Link' }).click();
  await expect(page.getByText('Link est à vous !')).toBeVisible();
  await expectAccessible(page);

  await open(page, '/tops');
  await expect(page.locator('.anime-top', { hasText: 'Zelda' })).toContainText('Link');
  // Les tops d'anime ne mélangent pas les jeux.
  await chooseUniverse(page, 'Anime & manga');
  await open(page, '/tops');
  await expect(page.locator('.anime-top', { hasText: 'Zelda' })).toHaveCount(0);

  // Pour Sam, Link est pris.
  await switchTo(page, 'Sam');
  await open(page, `/jeu/Q${BOTW}`);
  await expect(page.locator('.char-card', { hasText: 'Link' })).toContainText('Pris par Alex');
});

test('jeux vidéo : d’un jeu à l’autre, jamais les personnages du précédent (ni leurs images)', async ({ page }) => {
  await start(page, 'Alex');
  await chooseUniverse(page, 'Jeux vidéo');
  await open(page, `/jeu/Q${BOTW}`);
  await expect(page.locator('.char-card', { hasText: 'Link' })).toBeVisible();
  // Le jeu suivant répond lentement : ses personnages se font attendre.
  const other = SNAPSHOT.find((g) => g[0] !== BOTW);
  if (!other) throw new Error('liste des jeux vide');
  const [otherId, otherTitle] = other;
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('https://www.wikidata.org/w/api.php**', async (route) => {
    if (String(new URL(route.request().url()).searchParams.get('srsearch')).includes(`P1441=Q${otherId} `)) await gate;
    await route.fallback();
  });
  await page.goto(`./#/jeu/Q${otherId}`); // même page, autre jeu (sans rechargement)
  await expect(page.locator('main h1')).toHaveText(otherTitle);
  await expect(page.getByRole('status', { name: 'Chargement des personnages…' })).toBeVisible();
  await expect(page.locator('.char-card')).toHaveCount(0);
  release();
  await expect(page.locator('.char-card', { hasText: 'Héros' })).toBeVisible();
  await expect(page.locator('.char-card', { hasText: 'Link' })).toHaveCount(0);
});

test('Pokémon : une équipe de 6 par jeu, légendaires et fabuleux compris ; un Pokémon a un seul dresseur par jeu', async ({ page }) => {
  await start(page, 'Robin');
  await chooseUniverse(page, 'Pokémon');
  await open(page, '/explorer');
  await expect(page.getByRole('heading', { name: '3ᵉ génération' })).toBeVisible();
  // Les anciens jeux ne sont plus proposés ; les Légendes, si.
  await expect(page.getByRole('link', { name: 'Pokémon Rouge et Bleu' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Pokémon Légendes : Arceus' })).toBeVisible();
  await page.getByRole('link', { name: 'Pokémon Rouge Feu et Vert Feuille' }).click();
  await expect(page.locator('main h1')).toHaveText('Pokémon Rouge Feu et Vert Feuille');
  const grid = page.locator('.poke-grid');
  // La recherche (sans accents) trouve aussi les Pokémon au-delà des 120 premiers affichés.
  const search = page.getByLabel('Chercher (nom ou numéro)');
  for (const name of ['Bulbizarre', 'Salamèche', 'Pikachu', 'Évoli']) {
    await search.fill(name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
    await grid.getByRole('button', { name: new RegExp(`^${name} n°`) }).click();
    await expect(page.getByText(`${name} rejoint votre équipe !`).last()).toBeVisible();
  }
  await search.fill('');
  // Légendaire et fabuleux entrent dans l'équipe comme les autres.
  await page.getByRole('button', { name: /^Légendaires/ }).click();
  await grid.getByRole('button', { name: /^Mewtwo n°/ }).click();
  await expect(page.getByText('Mewtwo rejoint votre équipe !').last()).toBeVisible();
  await page.getByRole('button', { name: /^Fabuleux/ }).click();
  await grid.getByRole('button', { name: /^Mew n°/ }).click();
  await expect(page.locator('.team-slot').nth(5)).toContainText('Mew');
  await expect(page.locator('.team-slot-special')).toHaveCount(2);
  // Équipe complète (6) : plus personne, même pas un légendaire.
  await page.getByRole('button', { name: /^Légendaires/ }).click();
  await expect(grid.getByRole('button', { name: /^Artikodin n°/ })).toBeDisabled();
  await page.getByRole('button', { name: /^Tous/ }).click();
  await expect(grid.getByRole('button', { name: /^Rattata n°/ })).toBeDisabled();
  await expectAccessible(page);
  // Un ancien jeu : plus proposé.
  await open(page, '/pokemon/1');
  await expect(page.locator('main h1')).toHaveText('Jeu non proposé');

  // Sam : Pikachu est pris dans Rouge Feu et Vert Feuille, mais libre dans HeartGold et SoulSilver.
  await switchTo(page, 'Sam');
  await open(page, '/pokemon/7');
  const pika = page.locator('.poke-grid').getByRole('button', { name: /^Pikachu n°/ });
  await expect(pika).toBeDisabled();
  await expect(pika).toContainText('À Robin');
  await open(page, '/pokemon/10');
  await page.locator('.poke-grid').getByRole('button', { name: /^Pikachu n°/ }).click();
  // (Le message de Robin peut encore être affiché : on vérifie l'équipe elle-même.)
  await expect(page.locator('.team-slot').first()).toContainText('Pikachu');

  // La page de Robin, sujet Pokémon : son équipe.
  await open(page, '/membre/demo-0004-robin');
  const team = page.locator('.anime-top', { hasText: 'Pokémon Rouge Feu et Vert Feuille' });
  await expect(team).toContainText('6/6');
  await expect(team).toContainText('Mewtwo');
  // Le tri de la page dit combien de personnages il y a dans chaque sujet.
  const voir = page.getByRole('group', { name: 'Voir :' });
  await expect(voir.getByRole('button', { name: /^Pokémon 6 personnages$/ })).toHaveAttribute('aria-pressed', 'true');
  // Même page, sujet anime : rien de Pokémon ; le choix est gardé dans l'adresse.
  await voir.getByRole('button', { name: /^Anime & manga/ }).click();
  await expect(page).toHaveURL(/sujet=anime/);
  await expect(page.locator('.anime-top', { hasText: 'Pokémon' })).toHaveCount(0);
  await page.getByRole('link', { name: /^Tops 10/ }).click();
  await expect(page).toHaveURL(/onglet=top10.*sujet=anime|sujet=anime.*onglet=top10/);
  await expectAccessible(page);

  // Mon profil : les personnages proposés (avatar, thème, bannière, menu) triés par sujet.
  await switchTo(page, 'Robin');
  await open(page, '/profil');
  const sujet = page.getByRole('group', { name: 'Sujet :' });
  await expect(sujet.getByRole('button', { name: /^Pokémon/ })).toHaveAttribute('aria-pressed', 'true');
  const avatar = page.getByRole('region', { name: 'Avatar' });
  await expect(avatar.getByRole('button', { name: 'Mewtwo', exact: true })).toBeVisible();
  // Autres images d'un Pokémon : celles de PokéAPI (illustration, chromatique, HOME, sprite).
  await avatar.getByRole('button', { name: 'Pikachu', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Autres images de Pikachu' }).locator('.gallery li')).toHaveCount(6);
  await expectAccessible(page);
  await sujet.getByRole('button', { name: /^Anime & manga/ }).click();
  await expect(avatar.getByRole('button', { name: 'Mewtwo', exact: true })).toHaveCount(0);
  await sujet.getByRole('button', { name: /^Tous/ }).click();
  await expect(avatar.getByRole('button', { name: 'Mewtwo', exact: true })).toBeVisible();
});

test('défilé : jeux vidéo (seulement ceux avec des personnages), puis Pokémon jeu après jeu', async ({ page }) => {
  await start(page, 'Charlie');
  await chooseUniverse(page, 'Jeux vidéo');
  await open(page, '/defile');
  const stage = page.locator('.stage');
  const title = stage.getByRole('heading', { level: 2 });
  // Les jeux connus avec des personnages, du plus connu au moins connu.
  await expect(title).toHaveText(DEFILE_GAMES[0]);
  await stage.getByRole('button', { name: /Héros/ }).click();
  await stage.getByRole('button', { name: 'Valider le top 1' }).click();
  await expect(title).toHaveText(DEFILE_GAMES[1]);
  await page.getByRole('button', { name: 'Passer ce jeu' }).click();
  await expect(title).toHaveText(DEFILE_GAMES[2]);

  await chooseUniverse(page, 'Pokémon');
  await open(page, '/defile');
  await expect(title).toHaveText('Pokémon Rouge Feu et Vert Feuille');
  await stage.locator('.poke-grid').getByRole('button', { name: /^Pikachu n°/ }).click();
  await expect(page.getByText('Pikachu rejoint votre équipe !').last()).toBeVisible();
  await expect(title).toHaveText('Pokémon Rouge Feu et Vert Feuille'); // on reste sur le jeu pour finir l'équipe
  await page.getByRole('button', { name: 'Jeu suivant' }).click();
  await expect(title).toHaveText('Pokémon Or HeartGold et Argent SoulSilver');
  await expectAccessible(page);
});

test('tournoi et duels par sujet : Top 10 Pokémon à part ; on ne mise qu’un Pokémon contre un Pokémon', async ({ page }) => {
  await start(page, 'Sam');
  // Sam a un personnage d'anime et deux Pokémon.
  await open(page, '/anime/813');
  await page.locator('label[for="top-1"]').click();
  await page.getByRole('button', { name: 'Prendre (n°1) Gokuu Son' }).click();
  await expect(page.getByText('Gokuu Son est à vous !')).toBeVisible();
  await chooseUniverse(page, 'Pokémon');
  await open(page, '/pokemon/7');
  for (const name of ['Salamèche', 'Carapuce']) {
    await page.locator('.poke-grid').getByRole('button', { name: new RegExp(`^${name} n°`) }).click();
    await expect(page.getByText(`${name} rejoint votre équipe !`).last()).toBeVisible();
  }

  await open(page, '/tournoi');
  await expect(page.getByText(/Vous avez 2 Pokémon/)).toBeVisible();
  await page.getByRole('button', { name: 'Commencer le tournoi' }).click();
  await page.locator('.fighter').first().click();
  await expect(page.getByRole('heading', { name: /Mon Top 2 de tous les temps/ })).toBeVisible();
  await open(page, '/tops');
  await expect(page.getByRole('region', { name: 'Mon Top 10 Pokémon de tous les temps' }).locator('.top-chars li')).toHaveCount(2);

  // Un défi Pokémon ne propose que des Pokémon (pas Gokuu).
  await switchTo(page, 'Alex');
  await open(page, '/pokemon/7');
  await page.locator('.poke-grid').getByRole('button', { name: /^Pikachu n°/ }).click();
  await expect(page.getByText('Pikachu rejoint votre équipe !').last()).toBeVisible();
  await page.locator('.poke-grid li', { hasText: 'Salamèche' }).getByRole('link', { name: /Défier/ }).click();
  await expect(page.locator('main h1')).toHaveText('Lancer un défi');
  await expect(page.getByRole('group', { name: '2. Le Pokémon que vous misez' })).toContainText('Pikachu');
  await expect(page.getByRole('group', { name: /3\. Le Pokémon de Sam/ })).toContainText('Salamèche');
  await expect(page.getByRole('group', { name: /3\. Le Pokémon de Sam/ })).not.toContainText('Gokuu');
});
