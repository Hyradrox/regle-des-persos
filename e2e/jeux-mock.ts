/**
 * Jeux vidéo simulés : Wikidata, Wikipédia et Commons (la source par défaut), le relais IGDB
 * (VITE_JEUX_API dans .env.e2e, pour les adresses /jeu/<nombre>) ; images IGDB, Wikipédia et
 * PokéAPI remplacées par un pixel. La liste des jeux connus est la vraie (src/jeux/wikidata-jeux.json).
 */
import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';

export const JEUX_API = 'http://127.0.0.1:54399/jeux';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Jeux IGDB : Zelda (avec personnages), Mario (avec personnages), Tetris (sans personnage). */
export const GAMES = [
  { id: 7346, name: 'The Legend of Zelda: Breath of the Wild', cover: { image_id: 'cozelda' }, first_release_date: 1488499200, genres: [{ name: 'Adventure' }], total_rating: 95.2, total_rating_count: 2000 },
  { id: 1074, name: 'Super Mario 64', cover: { image_id: 'comario' }, first_release_date: 835574400, genres: [{ name: 'Platform' }], total_rating: 91, total_rating_count: 1500 },
  { id: 1693, name: 'Tetris', cover: { image_id: 'cotetris' }, first_release_date: 454204800, genres: [{ name: 'Puzzle' }], total_rating: 85, total_rating_count: 900 },
];
const CHARACTERS: Record<number, { id: number; name: string; mug_shot?: { image_id: string } }[]> = {
  7346: [
    { id: 101, name: 'Link', mug_shot: { image_id: 'mslink' } },
    { id: 102, name: 'Princess Zelda', mug_shot: { image_id: 'mszelda' } },
    { id: 103, name: 'Ganon' },
  ],
  1074: [
    { id: 201, name: 'Mario', mug_shot: { image_id: 'msmario' } },
    { id: 202, name: 'Bowser', mug_shot: { image_id: 'msbowser' } },
  ],
};

/** La vraie liste des jeux connus : [q, titre, année, popularité, personnages, image]. */
export const SNAPSHOT = (JSON.parse(readFileSync(new URL('../src/jeux/wikidata-jeux.json', import.meta.url), 'utf8')) as { jeux: [number, string, number | null, number, number, string | null][] }).jeux;
/** Les jeux du défilé, dans l'ordre (ceux qui ont au moins 3 personnages connus). */
export const DEFILE_GAMES = SNAPSHOT.filter((g) => g[4] >= 3).map((g) => g[1]);

/** Portrait de Ganon dans le wiki de fans de Zelda (simulé). */
export const FANDOM_GANON = 'https://static.wikia.nocookie.net/zelda_gamepedia_en/images/a/ab/Ganon.png/revision/latest/scale-to-width-down/400?cb=20240101';

/** Wikidata : Zelda Breath of the Wild (Link, Zelda, Ganon), Nintendo, Switch. */
export const BOTW = 17185964;
const ref = (q: number) => ({ mainsnak: { datavalue: { value: { id: `Q${q}` } } } });
const fr = (value: string) => ({ fr: { value } });
const WD: Record<string, unknown> = {
  [`Q${BOTW}`]: {
    id: `Q${BOTW}`,
    labels: fr('The Legend of Zelda: Breath of the Wild'),
    descriptions: fr('jeu vidéo de 2017'),
    sitelinks: { enwiki: { title: 'The Legend of Zelda: Breath of the Wild' }, frwiki: { title: 'The Legend of Zelda: Breath of the Wild' } },
    claims: {
      P31: [ref(7889)],
      P674: [ref(12000001), ref(12000002)],
      P178: [ref(8093)],
      P400: [ref(19610114)],
      P577: [{ mainsnak: { datavalue: { value: { time: '+2017-03-03T00:00:00Z' } } } }],
      // Son wiki de fans (Fandom) : zelda.fandom.com.
      P6262: [{ mainsnak: { datavalue: { value: 'zelda:The_Legend_of_Zelda:_Breath_of_the_Wild' } } }],
    },
  },
  Q12000001: { id: 'Q12000001', labels: fr('Link'), sitelinks: { enwiki: { title: 'Link (The Legend of Zelda)' } } },
  Q12000002: { id: 'Q12000002', labels: fr('Princesse Zelda'), sitelinks: { enwiki: { title: 'Princess Zelda' } } },
  Q12000003: { id: 'Q12000003', labels: fr('Ganon'), sitelinks: {} },
  Q8093: { id: 'Q8093', labels: fr('Nintendo') },
  Q19610114: { id: 'Q19610114', labels: fr('Nintendo Switch') },
};
/** Les autres jeux : deux personnages chacun, « Héros » et « Rival ». */
const genericCharacters = (game: number) => [490_000_000 + (game % 4_000_000) * 2, 490_000_001 + (game % 4_000_000) * 2];
function entity(id: string): unknown {
  if (WD[id]) return WD[id];
  const n = Number(id.slice(1));
  if (n >= 490_000_000) return { id, labels: fr(n % 2 ? 'Rival' : 'Héros'), sitelinks: {} };
  return { id, labels: fr(SNAPSHOT.find((g) => g[0] === n)?.[1] ?? `Jeu ${id}`), sitelinks: {}, claims: { P31: [ref(7889)] } };
}

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(body) });

/** Fichiers du wiki One Piece simulé : portrait (infobox), scène large, icône et image trop petite (écartées). */
const LUFFY_FILES: Record<string, [number, number]> = { 'Luffy_Infobox.png': [500, 700], 'Gear_5_Scene.png': [1920, 1080], 'Straw_Hat_Icon.png': [512, 512], 'Luffy_Small.png': [100, 100] };
export const FANDOM_FILE = (f: string, width?: number) => `https://static.wikia.nocookie.net/onepiece/images/a/ab/${f}/revision/latest${width ? `/scale-to-width-down/${width}` : ''}?cb=20240101`;

/** Wiki de fans de One Piece (deviné d'après le titre) : la page de Luffy et ses images. */
function onePieceWiki(route: Route, p: URLSearchParams) {
  if (p.get('action') === 'parse') {
    const page = String(p.get('page'));
    if (page !== 'Monkey D. Luffy') return json(route, { error: { code: 'missingtitle', info: 'The page you specified doesn\'t exist.' } });
    return json(route, { parse: { title: page, images: ['Luffy_Infobox.png', 'Gear_5_Scene.png', 'Straw_Hat_Icon.png', 'Luffy_Small.png'] } });
  }
  const titles = String(p.get('titles')).split('|');
  // Galeries de la page (« /Gallery ») : aucune.
  if (!p.get('prop') && !p.get('meta')) return json(route, { query: { pages: Object.fromEntries(titles.map((t, i) => [String(-i - 1), { title: t, missing: '' }])) } });
  if (p.get('prop') === 'imageinfo') {
    const pages = titles.map((t, i) => {
      const f = t.replace(/^File:/, '');
      const [width, height] = LUFFY_FILES[f] ?? [0, 0];
      return [String(-i - 1), { title: t.replace(/_/g, ' '), imageinfo: [{ url: FANDOM_FILE(f), thumburl: FANDOM_FILE(f, 600), width, height, mime: 'image/png' }] }];
    });
    return json(route, { query: { pages: Object.fromEntries(pages) } });
  }
  // Page du personnage : « Luffy Monkey D. » redirige vers « Monkey D. Luffy ».
  const luffy = titles.find((t) => /luffy/i.test(t));
  return json(route, {
    query: {
      redirects: luffy ? [{ from: luffy, to: 'Monkey D. Luffy' }] : [],
      pages: luffy ? { '1': { title: 'Monkey D. Luffy', pageimage: 'Luffy_Infobox.png' } } : { '-1': { title: titles[0], missing: '' } },
      general: { sitename: 'One Piece Wiki' },
    },
  });
}

export async function mockJeux(page: Page): Promise<void> {
  for (const host of ['https://upload.wikimedia.org/**', 'https://thumb.wikimedia.org/**']) {
    await page.route(host, (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  }
  await page.route('https://www.wikidata.org/w/api.php**', (route) => {
    const p = new URL(route.request().url()).searchParams;
    if (p.get('action') === 'wbgetentities') return json(route, { entities: Object.fromEntries(String(p.get('ids')).split('|').map((id) => [id, entity(id)])) });
    if (p.get('action') === 'wbgetclaims') {
      const claims = (entity(String(p.get('entity'))) as { claims?: Record<string, unknown> }).claims ?? {};
      const property = String(p.get('property'));
      return json(route, { claims: { [property]: claims[property] ?? [] } });
    }
    const q = String(p.get('srsearch'));
    const inGame = /haswbstatement:P1441=Q(\d+)/.exec(q);
    const ids = inGame ? (Number(inGame[1]) === BOTW ? [12000003] : genericCharacters(Number(inGame[1]))) : /zelda/i.test(q) ? [BOTW] : [];
    const offset = Number(p.get('sroffset') ?? 0);
    return json(route, { query: { search: offset ? [] : ids.map((id) => ({ title: `Q${id}` })), searchinfo: { totalhits: ids.length } } });
  });
  await page.route('https://en.wikipedia.org/w/api.php**', (route) => {
    const titles = String(new URL(route.request().url()).searchParams.get('titles')).split('|');
    return json(route, { query: { pages: Object.fromEntries(titles.map((t, i) => [String(i + 1), { title: t, thumbnail: { source: `https://upload.wikimedia.org/wikipedia/en/a/ab/${t.replace(/\W/g, '_')}.png` } }])) } });
  });
  await page.route('https://commons.wikimedia.org/w/api.php**', (route) => json(route, { query: { pages: {} } }));
  await page.route('https://fr.wikipedia.org/**/The_Legend_of_Zelda*', (route) =>
    json(route, { type: 'standard', extract: 'Breath of the Wild est un jeu d’action-aventure.', content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild' } } }),
  );
  // Wikis de fans : zelda.fandom.com a un portrait de Ganon (absent de Wikipédia) ; les autres wikis n'existent pas.
  await page.route('https://*.fandom.com/**', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'onepiece.fandom.com') return onePieceWiki(route, u.searchParams);
    if (u.hostname !== 'zelda.fandom.com') return route.fulfill({ status: 404, body: 'Not a valid community' });
    const titles = String(u.searchParams.get('titles')).split('|');
    return json(route, { query: { pages: Object.fromEntries(titles.map((t, i) => [String(i + 1), t === 'Ganon' ? { title: t, thumbnail: { source: FANDOM_GANON } } : { title: t, missing: '' }])) } });
  });
  await page.route('https://static.wikia.nocookie.net/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  await page.route('https://images.igdb.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  await page.route('https://raw.githubusercontent.com/PokeAPI/sprites/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL }));
  await page.route(`${JEUX_API}**`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
    const r = route.request().postDataJSON() as { op: string; page?: number; q?: string; id?: number; jeu?: number; ids?: number[] };
    switch (r.op) {
      case 'populaires':
        return json(route, r.page === 1 ? GAMES : []);
      case 'recherche':
        return json(route, GAMES.filter((g) => g.name.toLowerCase().includes(String(r.q).toLowerCase())));
      case 'jeu': {
        const g = GAMES.find((x) => x.id === r.id);
        return json(route, g ? [{ ...g, summary: 'Link wakes up.', platforms: [{ name: 'Nintendo Switch' }], involved_companies: [{ company: { name: 'Nintendo' }, developer: true }] }] : []);
      }
      case 'persos':
        return json(route, r.page === 1 ? (CHARACTERS[r.jeu ?? 0] ?? []) : []);
      case 'avec_persos':
        return json(route, Object.entries(CHARACTERS).flatMap(([game, list]) => list.map((c) => ({ id: c.id, games: [Number(game)] }))).filter((c) => r.ids?.includes(c.games[0])));
      default:
        return route.fulfill({ status: 400, body: '{}' });
    }
  });
}
