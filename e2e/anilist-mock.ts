/** AniList simulé : quelques œuvres et personnages fixes, images remplacées par un pixel. */
import type { Page, Route } from '@playwright/test';

const IMG = (path: string) => `https://s4.anilist.co/file/anilistcdn/${path}`;

export const ANIME = [
  { id: 813, type: 'ANIME', title: { romaji: 'Dragon Ball Z', english: null, native: 'ドラゴンボールZ' }, coverImage: { large: IMG('media/anime/cover/medium/bx813.png') }, format: 'TV', startDate: { year: 1989 }, genres: ['Action', 'Adventure', 'Comedy'], averageScore: 81 },
  { id: 21, type: 'ANIME', title: { romaji: 'ONE PIECE', english: 'ONE PIECE', native: 'ONE PIECE' }, coverImage: { large: IMG('media/anime/cover/medium/bx21.png') }, format: 'TV', startDate: { year: 1999 }, genres: ['Action', 'Adventure', 'Comedy'], averageScore: 88 },
  { id: 16498, type: 'ANIME', title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan', native: '進撃の巨人' }, coverImage: { large: IMG('media/anime/cover/medium/bx16498.png') }, format: 'TV', startDate: { year: 2013 }, genres: ['Action', 'Drama'], averageScore: 85 },
];

export const MANGA = [
  { id: 30002, type: 'MANGA', title: { romaji: 'Berserk', english: 'Berserk', native: 'ベルセルク' }, coverImage: { large: IMG('media/manga/cover/medium/bx30002.png') }, format: 'MANGA', startDate: { year: 1989 }, genres: ['Action', 'Drama'], averageScore: 93 },
];

/** Le manga de L'Attaque des Titans : ses personnages s'ajoutent à ceux de l'anime. */
const AOT_MANGA = { id: 53390, type: 'MANGA', title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan', native: '進撃の巨人' }, coverImage: { large: IMG('media/manga/cover/medium/bx53390.png') }, format: 'MANGA', startDate: { year: 2009 }, genres: ['Action', 'Drama'], averageScore: 84 };

/** Deuxième page du défilé (chargée toute seule). */
const NARUTO = { id: 20, type: 'ANIME', title: { romaji: 'NARUTO', english: 'Naruto', native: 'NARUTO -ナルト-' }, coverImage: { large: IMG('media/anime/cover/medium/bx20.png') }, format: 'TV', startDate: { year: 2002 }, genres: ['Action', 'Adventure'], averageScore: 79 };

/** Une saison 2 : fait partie de l'anime complet de la saison 1. */
const SEQUEL = { id: 20958, type: 'ANIME', title: { romaji: 'Shingeki no Kyojin Season 2', english: 'Attack on Titan Season 2', native: null }, coverImage: { large: IMG('media/anime/cover/medium/bx20958.png') }, format: 'TV', startDate: { year: 2017 }, genres: ['Action'], averageScore: 84 };

/** JoJo (début de la vraie chaîne AniList) : parties 1-2, partie 3 en deux saisons, partie 4. */
const jojo = (id: number, english: string, year: number) => ({ id, type: 'ANIME', title: { romaji: english, english, native: null }, coverImage: { large: IMG(`media/anime/cover/medium/bx${id}.png`) }, format: 'TV', startDate: { year }, genres: ['Action', 'Adventure'], averageScore: 80 });
export const JOJO = [
  jojo(14719, "JoJo's Bizarre Adventure (TV)", 2012),
  jojo(20474, "JoJo's Bizarre Adventure: Stardust Crusaders", 2014),
  jojo(20799, "JoJo's Bizarre Adventure: Stardust Crusaders - Battle in Egypt", 2015),
  jojo(21450, "JoJo's Bizarre Adventure: Diamond is Unbreakable", 2016),
];

/** Manga ouverts (leur top se fait sur le manga) : JoJo parties 8 et 9 (sans anime), Gantz (et son anime). */
const openManga = (id: number, title: string, year: number) => ({ id, type: 'MANGA', title: { romaji: title, english: title, native: null }, coverImage: { large: IMG(`media/manga/cover/medium/bx${id}.png`) }, format: 'MANGA', startDate: { year }, genres: ['Action'], averageScore: 85 });
export const OPEN_MANGA = [openManga(55515, 'JoJolion', 2011), openManga(138072, 'The JOJOLands', 2023), openManga(30564, 'Gantz', 2000)];
const GANTZ = { id: 384, type: 'ANIME', title: { romaji: 'Gantz', english: 'Gantz', native: null }, coverImage: { large: IMG('media/anime/cover/medium/bx384.png') }, format: 'TV', startDate: { year: 2004 }, genres: ['Action', 'Sci-Fi'], averageScore: 70 };

/** Liens entre saisons : L'Attaque des Titans saison 1 → saison 2 ; JoJo, d'une saison à l'autre ; Gantz. */
const LINKS: Record<number, { type: string; to: number }[]> = {
  16498: [{ type: 'SEQUEL', to: 20958 }, { type: 'SOURCE', to: 53390 }],
  20958: [{ type: 'PREQUEL', to: 16498 }, { type: 'SOURCE', to: 53390 }],
  53390: [{ type: 'ADAPTATION', to: 16498 }, { type: 'ADAPTATION', to: 20958 }],
  14719: [{ type: 'SEQUEL', to: 20474 }],
  20474: [{ type: 'PREQUEL', to: 14719 }, { type: 'SEQUEL', to: 20799 }],
  20799: [{ type: 'PREQUEL', to: 20474 }, { type: 'SEQUEL', to: 21450 }],
  21450: [{ type: 'PREQUEL', to: 20799 }],
  384: [{ type: 'SOURCE', to: 30564 }],
  30564: [{ type: 'ADAPTATION', to: 384 }],
};
const ALL_ANIME = [...ANIME, SEQUEL, ...JOJO, NARUTO];
const ALL = [...ALL_ANIME, AOT_MANGA, ...OPEN_MANGA, GANTZ];

export const CHARACTERS: Record<number, { id: number; name: string; role: string }[]> = {
  16498: [
    { id: 40882, name: 'Eren Yeager', role: 'MAIN' },
    { id: 40881, name: 'Mikasa Ackerman', role: 'MAIN' },
  ],
  20958: [{ id: 40882, name: 'Eren Yeager', role: 'MAIN' }],
  // Manga : Eren (aussi dans l'anime) et une personnage qu'on ne voit que dans les scans.
  53390: [
    { id: 40882, name: 'Eren Yeager', role: 'MAIN' },
    { id: 99001, name: 'Ymir Fritz', role: 'SUPPORTING' },
  ],
  20: [{ id: 17, name: 'Naruto Uzumaki', role: 'MAIN' }],
  813: [
    { id: 246, name: 'Gokuu Son', role: 'MAIN' },
    { id: 913, name: 'Vegeta', role: 'MAIN' },
    { id: 2093, name: 'Gohan Son', role: 'MAIN' },
    { id: 2094, name: 'Piccolo', role: 'MAIN' },
  ],
  21: [
    { id: 40, name: 'Luffy Monkey D.', role: 'MAIN' },
    { id: 62, name: 'Zoro Roronoa', role: 'MAIN' },
  ],
  14719: [
    { id: 5129, name: 'Jonathan Joestar', role: 'MAIN' },
    { id: 4004, name: 'Joseph Joestar', role: 'MAIN' },
  ],
  20474: [
    { id: 4003, name: 'Jotaro Kujo', role: 'MAIN' },
    { id: 4004, name: 'Joseph Joestar', role: 'MAIN' },
  ],
  20799: [
    { id: 4003, name: 'Jotaro Kujo', role: 'MAIN' },
    { id: 7224, name: 'Iggy', role: 'SUPPORTING' },
  ],
  21450: [
    { id: 18587, name: 'Josuke Higashikata', role: 'MAIN' },
    { id: 4003, name: 'Jotaro Kujo', role: 'SUPPORTING' },
  ],
  55515: [{ id: 88001, name: 'Yasuho Hirose', role: 'MAIN' }],
  138072: [{ id: 88002, name: 'Jodio Joestar', role: 'MAIN' }],
  // Gantz : l'anime n'adapte que le début ; Masaru Kato est aussi dans le manga.
  384: [{ id: 3001, name: 'Kei Kurono', role: 'MAIN' }],
  30564: [
    { id: 3001, name: 'Kei Kurono', role: 'MAIN' },
    { id: 3002, name: 'Masaru Kato', role: 'MAIN' },
  ],
};

/** Image orange de Luffy : le thème doit prendre cette couleur. */
const ORANGE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4FcEDAAN+AU+hW/ICAAAAAElFTkSuQmCC', 'base64');
export const SCENE = (n: number) => `https://img1.ak.crunchyroll.com/i/spire1-tmb/onepiece${n}_full.jpg`;

/** Images liées à Luffy : One Piece (couverture, bannière, deux scènes d'épisodes). */
const GALLERY: Record<number, unknown[]> = {
  40: [
    {
      id: 21,
      type: 'ANIME',
      isAdult: false,
      title: { romaji: 'ONE PIECE', english: 'ONE PIECE' },
      coverImage: { extraLarge: IMG('media/anime/cover/large/bx21-xl.png') },
      bannerImage: IMG('media/anime/banner/21-banner.jpg'),
      streamingEpisodes: [
        { title: 'Episode 1 - Je suis Luffy', thumbnail: SCENE(1) },
        { title: 'Episode 2', thumbnail: SCENE(2) },
      ],
    },
  ],
};

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'X-RateLimit-Remaining': '29' }, body: JSON.stringify(body) });

/** Titres français simulés (Wikidata) et une présentation (Wikipédia). */
const FRENCH: Record<string, { fr: string; article?: string }> = {
  '16498': { fr: "L'Attaque des Titans", article: 'L%27Attaque_des_Titans' },
  '813': { fr: 'Dragon Ball Z', article: 'Dragon_Ball_Z' },
  '21': { fr: 'One Piece' },
};

/** Branche les fausses réponses. Renvoie le compteur de requêtes AniList (cache vérifiable). */
export async function mockAniList(page: Page): Promise<{ requests: number }> {
  const stats = { requests: 0 };
  await page.route('https://query.wikidata.org/**', (route) => {
    const query = new URL(route.request().url()).searchParams.get('query') ?? '';
    const ids = [...query.matchAll(/"(\d+)"/g)].map((m) => m[1]);
    const bindings = ids
      .filter((id) => FRENCH[id] && query.includes('P8729'))
      .map((id) => ({ al: { value: id }, fr: { value: FRENCH[id].fr }, ...(FRENCH[id].article ? { article: { value: `https://fr.wikipedia.org/wiki/${FRENCH[id].article}` } } : {}) }));
    return json(route, { results: { bindings } });
  });
  await page.route('https://fr.wikipedia.org/**', (route) =>
    json(route, { type: 'standard', extract: 'Dragon Ball Z est une série télévisée d’animation japonaise.', content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/Dragon_Ball_Z' } } }),
  );
  await page.route('https://s4.anilist.co/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: route.request().url().endsWith('/character/large/40.png') ? ORANGE : PIXEL }),
  );
  await page.route('https://img1.ak.crunchyroll.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: PIXEL }));
  await page.route('https://graphql.anilist.co/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
    stats.requests += 1;
    const { query, variables } = route.request().postDataJSON() as { query: string; variables: Record<string, unknown> };
    if (query.includes('Page(') && query.includes('relations')) {
      // Défilé : une page d'anime (la saison 2 vient avant sa saison 1 ; JoJo à la fin, saisons mêlées).
      const pool = [ANIME[0], ANIME[1], SEQUEL, ANIME[2], JOJO[3], JOJO[0], JOJO[1], JOJO[2]];
      const pages: Record<number, typeof pool> = { 1: pool, 2: [NARUTO] };
      const media = (pages[Number(variables.page)] ?? []).map((m) => ({
        ...m,
        relations: { edges: (LINKS[m.id] ?? []).map((l) => ({ relationType: l.type, node: { type: ALL.find((x) => x.id === l.to)?.type ?? 'ANIME', format: ALL.find((x) => x.id === l.to)?.format ?? 'TV' } })) },
        characters: { edges: (CHARACTERS[m.id] ?? []).map((c) => ({ role: c.role, node: { id: c.id, name: { full: c.name, native: null }, image: { large: IMG(`character/large/${c.id}.png`) } } })) },
      }));
      return json(route, { data: { Page: { pageInfo: { hasNextPage: variables.page === 1, currentPage: Number(variables.page) }, media } } });
    }
    if (query.includes('Character(')) {
      // Images liées à un personnage (avatar, bannière).
      const id = Number(variables.id);
      const name = Object.values(CHARACTERS).flat().find((c) => c.id === id)?.name ?? null;
      return json(route, { data: { Character: { id, name: { full: name, alternative: [] }, image: { large: IMG(`character/large/${id}.png`) }, media: { nodes: GALLERY[id] ?? [] } } } });
    }
    if (query.includes('s0: Media(')) {
      // Personnages de toutes les saisons d'un anime (une requête groupée, page 1 seulement).
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(variables)) {
        if (!/^s\d+$/.test(k)) continue;
        // Une page par œuvre (s0 avec p0, s1 avec p1…).
        const list = Number(variables[`p${k.slice(1)}`] ?? 1) === 1 ? (CHARACTERS[Number(v)] ?? []) : [];
        data[k] = { characters: { pageInfo: { hasNextPage: false }, edges: list.map((c, i) => ({ role: c.role, node: { id: c.id, name: { full: c.name, native: null }, image: { large: IMG(`character/large/${c.id}.png`) }, favourites: 1000 - i } })) } };
      }
      return json(route, { data });
    }
    if (!query.includes('Page(') && query.includes('relations')) {
      // Chaîne des saisons : l'œuvre et ses liens sur 3 niveaux.
      const nested = (id: number, depth: number): unknown => {
        const m = ALL.find((x) => x.id === id);
        return { id, type: m?.type ?? 'ANIME', format: m?.format ?? 'TV', title: m?.title ?? { romaji: `Œuvre ${id}` }, coverImage: m?.coverImage ?? null, startDate: m?.startDate ?? null, ...(depth < 3 ? { relations: { edges: (LINKS[id] ?? []).map((l) => ({ relationType: l.type, node: nested(l.to, depth + 1) })) } } : {}) };
      };
      return json(route, { data: { Media: nested(Number(variables.id), 0) } });
    }
    if (query.includes('Page(')) {
      const pool = variables.type === 'MANGA' ? MANGA : ANIME;
      const s = String(variables.search ?? '').toLowerCase();
      const g = variables.genre as string | undefined;
      const media = pool.filter((m) => (!s || `${m.title.romaji} ${m.title.english ?? ''}`.toLowerCase().includes(s)) && (!g || m.genres.includes(g)));
      return json(route, { data: { Page: { pageInfo: { hasNextPage: false, currentPage: 1 }, media } } });
    }
    const id = Number(variables.id);
    const m = [...ALL, ...MANGA].find((x) => x.id === id);
    if (query.includes('characters(')) {
      const edges = (CHARACTERS[id] ?? []).map((c) => ({ role: c.role, node: { id: c.id, name: { full: c.name, native: null }, image: { large: IMG(`character/large/${c.id}.png`) } } }));
      return json(route, { data: { Media: m ? { characters: { pageInfo: { hasNextPage: false, currentPage: 1 }, edges } } : null } });
    }
    if (!m) return route.fulfill({ status: 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: { Media: null }, errors: [{ message: 'Not Found.', status: 404 }] }) });
    return json(route, { data: { Media: { ...m, bannerImage: null, description: 'Goku protects the Earth.<br>A <i>classic</i>.', episodes: m.type === 'ANIME' ? 291 : null, chapters: m.type === 'MANGA' ? 380 : null, status: 'FINISHED' } } });
  });
  return stats;
}
