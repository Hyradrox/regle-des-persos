import { expect, test } from '@playwright/test';
import { chooseUniverse, expectAccessible, expectNoHorizontalScroll, open, start } from './helpers';

const PAGES: [string, string][] = [
  ['/', 'Bonjour Alex'],
  ['/defile', 'Défilé'],
  ['/tournoi', 'Tournoi'],
  ['/menu', 'Menu'],
  ['/explorer', 'Explorer'],
  ['/explorer?type=manga', 'Explorer'],
  ['/anime/813', 'Dragon Ball Z'],
  ['/manga/30002', 'Berserk'],
  ['/tops', 'Mes tops'],
  ['/tops?onglet=top10', 'Mes tops'],
  ['/liste', 'Ma liste'],
  ['/duels', 'Duels'],
  ['/duels/nouveau', 'Lancer un défi'],
  ['/famille', 'La famille'],
  ['/membre/demo-0002-sam', 'Sam'],
  ['/profil', 'Mon profil'],
  ['/admin', 'Administration'],
  ['/page/inexistante', 'Page introuvable'],
  ['/jeu/7346', 'The Legend of Zelda: Breath of the Wild'],
  ['/jeu/Q17185964', 'The Legend of Zelda: Breath of the Wild'],
  ['/pokemon/7', 'Pokémon Rouge Feu et Vert Feuille'],
  ['/pokemon/1', 'Jeu non proposé'],
  ['/manga/30564', 'Gantz'],
  ['/anime/384', 'Gantz'],
  ['/manga/55515', 'JoJolion'],
];

for (const [path, title] of PAGES) {
  test(`${path} : un seul h1, accessible, sans débordement`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page);
    await open(page, path);
    await expect(page.locator('main h1')).toHaveText(title);
    await expect(page).toHaveTitle(/Règle des persos/);
    // Contenu chargé (plus d'indicateur de chargement) avant de vérifier la mise en page et l'accessibilité.
    await expect(page.locator('main .loading')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
}

test('la page de connexion est accessible', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
});

test('aucune requête hors d’AniList, Wikidata et Wikipédia', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await start(page);
  for (const [p, ready] of [
    ['/explorer', '.media-card'],
    ['/anime/813', '.char-card'],
    ['/duels', '#board-title'],
    ['/famille', '.member-card'],
  ]) {
    await open(page, p);
    await expect(page.locator(ready).first()).toBeVisible();
  }
  const allowed = ['127.0.0.1:4183', 'graphql.anilist.co', 's4.anilist.co', 'query.wikidata.org', 'fr.wikipedia.org'];
  expect([...hosts].filter((h) => !allowed.includes(h))).toEqual([]);
  expect(hosts.has('graphql.anilist.co')).toBe(true);
});

test('jeux vidéo : aucune requête hors de Wikidata, Wikipédia, Wikimedia et du wiki de fans', async ({ page }) => {
  await start(page);
  await chooseUniverse(page, 'Jeux vidéo');
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  for (const [p, ready] of [
    ['/explorer', '.media-card'],
    ['/jeu/Q17185964', '.char-card'],
    ['/defile', '.stage'],
  ]) {
    await open(page, p);
    await expect(page.locator(ready).first()).toBeVisible();
  }
  // s4.anilist.co : image par défaut d'un personnage ou d'un jeu sans image (la même pour tous les sujets).
  const allowed = ['127.0.0.1:4183', 'www.wikidata.org', 'en.wikipedia.org', 'fr.wikipedia.org', 'commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org', 's4.anilist.co', 'zelda.fandom.com', 'static.wikia.nocookie.net'];
  expect([...hosts].filter((h) => !allowed.includes(h))).toEqual([]);
  expect(hosts.has('www.wikidata.org')).toBe(true);
});

test('la navigation principale signale la page active', async ({ page, isMobile }) => {
  await start(page);
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  const items = isMobile
    ? ['Défilé', 'Mes tops', 'Duels', 'Menu']
    : ['Défilé', 'Explorer', 'Mes tops', 'Tournoi', 'Ma liste', 'Duels', 'Famille'];
  for (const [label, title] of items.map((l) => [l, l === 'Famille' ? 'La famille' : l])) {
    await nav.getByRole('link', { name: label }).click();
    await expect(page.locator('main h1')).toHaveText(title);
    await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
  }
  if (isMobile) {
    await page.getByRole('link', { name: 'Famille', exact: true }).click();
    await expect(page.locator('main h1')).toHaveText('La famille');
  }
});
