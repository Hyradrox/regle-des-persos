/** JoJo : découpage par partie (chaîne réelle d'AniList, relevée en décembre 2026). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAniListCache, resetRateLimitForTests } from '../src/anilist/client';
import { getFranchise, getMangaWork, jojoPart, type Franchise, type SeasonInfo } from '../src/anilist/franchise';
import { isOpenManga, JOJO_MANGA_PARTS, openMangaAmong } from '../src/domain/manga';
import { workPath, workType } from '../src/domain/universe';
import { groupJojoParts, isJojoTitle, jojoPartLabel, jojoPartNumber, jojoPartTitle, jojoSection } from '../src/domain/jojo';

const CHAIN: [number, string, string, number][] = [
  [14719, "JoJo's Bizarre Adventure (TV)", 'TV', 2012],
  [20474, "JoJo's Bizarre Adventure: Stardust Crusaders", 'TV', 2014],
  [20799, "JoJo's Bizarre Adventure: Stardust Crusaders - Battle in Egypt", 'TV', 2015],
  [21450, "JoJo's Bizarre Adventure: Diamond is Unbreakable", 'TV', 2016],
  [102883, "JoJo's Bizarre Adventure: Golden Wind", 'TV', 2018],
  [131942, "JoJo's Bizarre Adventure: STONE OCEAN", 'ONA', 2021],
  [146722, "JoJo's Bizarre Adventure: STONE OCEAN Part 2", 'ONA', 2022],
  [190327, "STEEL BALL RUN JoJo's Bizarre Adventure 1st STAGE", 'ONA', 2026],
  [210482, "STEEL BALL RUN JoJo's Bizarre Adventure 2nd - 3rd STAGE", 'ONA', 2026],
  [220622, "STEEL BALL RUN JoJo's Bizarre Adventure 4th - 6th STAGE", 'ONA', 2027],
];
const seasons: SeasonInfo[] = CHAIN.map(([id, title, format, year]) => ({ id, title, format, year, image: 'https://s4.anilist.co/x.png' }));
const FULL: Franchise = { rootId: 14719, seasons };

describe('parties de JoJo', () => {
  it('reconnaît les titres et les numéros de partie', () => {
    expect(isJojoTitle("JoJo's Bizarre Adventure (TV)")).toBe(true);
    expect(isJojoTitle('JoJo no Kimyou na Bouken: Ougon no Kaze')).toBe(true);
    expect(isJojoTitle('Attack on Titan')).toBe(false);
    expect(jojoPartNumber('JoJo no Kimyou na Bouken: Ougon no Kaze')).toBe(5);
    expect(jojoPartNumber('JoJo no Kimyou na Bouken: Diamond wa Kudakenai')).toBe(4);
    expect(jojoPartNumber("JoJo's Bizarre Adventure: STONE OCEAN Part 2")).toBe(6);
    expect(jojoPartNumber("JoJo's Bizarre Adventure (TV)")).toBeNull();
    expect(jojoPartLabel(1)).toBe('Parties 1 et 2 : Phantom Blood et Battle Tendency');
    expect(jojoPartTitle(3)).toBe('JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders');
  });

  it('range la chaîne réelle en 6 parties, dans l’ordre', () => {
    expect(groupJojoParts(seasons).map((p) => [p.n, p.seasons.map((s) => s.id)])).toEqual([
      [1, [14719]],
      [3, [20474, 20799]],
      [4, [21450]],
      [5, [102883]],
      [6, [131942, 146722]],
      [7, [190327, 210482, 220622]],
    ]);
  });

  it('une saison mène à sa partie, avec son titre et la liste des parties', () => {
    const f = jojoPart(FULL, 20799);
    expect(f).toMatchObject({ rootId: 20474, title: 'JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders' });
    expect(f?.seasons.map((s) => s.id)).toEqual([20474, 20799]);
    expect(f?.parts?.map((p) => p.label)).toEqual([
      'Parties 1 et 2 : Phantom Blood et Battle Tendency',
      'Partie 3 : Stardust Crusaders',
      'Partie 4 : Diamond is Unbreakable',
      'Partie 5 : Golden Wind',
      'Partie 6 : Stone Ocean',
      'Partie 7 : Steel Ball Run',
      'Partie 8 : JoJolion',
      'Partie 9 : The JOJOLands',
    ]);
    // Les parties 8 et 9 n'existent qu'en manga : elles mènent à la page du manga.
    expect(f?.parts?.slice(6).map((p) => [p.rootId, p.manga, p.seasons.length])).toEqual([
      [55515, true, 0],
      [138072, true, 0],
    ]);
    expect(jojoPart(FULL, 14719)?.seasons.map((s) => s.id)).toEqual([14719]);
  });

  it('chaque partie garde son propre manga', () => {
    const manga = (id: number, title: string) => ({ id, title, format: 'MANGA', year: 1990, image: 'https://s4.anilist.co/x.png' });
    const withSources: Franchise = {
      rootId: 14719,
      seasons: seasons.map((s) => ({ ...s, sourceIds: s.id === 14719 ? [31517, 31630] : s.id === 20474 || s.id === 20799 ? [30872] : [] })),
      sources: [manga(31517, 'Phantom Blood'), manga(31630, 'Sentou Chouryuu'), manga(30872, 'Stardust Crusaders')],
    };
    expect(jojoPart(withSources, 20799)?.sources?.map((s) => s.id)).toEqual([30872]);
    expect(jojoPart(withSources, 14719)?.sources?.map((s) => s.id)).toEqual([31517, 31630]);
    expect(jojoPart(withSources, 21450)?.sources).toEqual([]);
  });

  it('hors de JoJo, ou hors de la chaîne (une OVA à part) : pas de découpage', () => {
    expect(jojoPart({ rootId: 1, seasons: [{ ...seasons[0], id: 1, title: 'Attack on Titan' }] }, 1)).toBeNull();
    expect(jojoPart(FULL, 666)).toBeNull();
  });

  it('dans un profil : les parties dans l’ordre, un ancien top garde son titre et passe après', () => {
    expect(jojoSection(jojoPartTitle(1))).toEqual({ order: 1, label: 'Parties 1 et 2 : Phantom Blood et Battle Tendency' });
    expect(jojoSection(jojoPartTitle(6))).toEqual({ order: 6, label: 'Partie 6 : Stone Ocean' });
    expect(jojoSection("JoJo's Bizarre Adventure (TV)")).toEqual({ order: 100, label: "JoJo's Bizarre Adventure (TV)" });
  });
});

describe('JoJo depuis AniList', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Répond comme AniList : chaque saison a pour préquelle la précédente et pour suite la suivante. */
  function stubChain() {
    const node = (i: number, depth: number): unknown => {
      const [id, title, format, year] = CHAIN[i];
      // Comme l'API réelle : au-delà de deux niveaux, la liste de liens revient vide.
      const edges =
        depth >= 2
          ? []
          : [i > 0 ? { relationType: 'PREQUEL', node: node(i - 1, depth + 1) } : null, i < CHAIN.length - 1 ? { relationType: 'SEQUEL', node: node(i + 1, depth + 1) } : null].filter(Boolean);
      return { id, type: 'ANIME', format, title: { english: title }, startDate: { year }, relations: { edges } };
    };
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const { variables } = JSON.parse(init.body) as { variables: { id: number } };
      const i = CHAIN.findIndex(([id]) => id === variables.id);
      return new Response(JSON.stringify({ data: { Media: i < 0 ? null : node(i, 0) } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  it('depuis Steel Ball Run (la remontée s’arrête aux ONA) : repart de 2012 et trouve la partie 7', async () => {
    clearAniListCache();
    resetRateLimitForTests();
    stubChain();
    const f = await getFranchise(210482);
    expect(f.rootId).toBe(190327);
    expect(f.title).toBe('JoJo’s Bizarre Adventure – Partie 7 : Steel Ball Run');
    expect(f.seasons.map((s) => s.id)).toEqual([190327, 210482, 220622]);
    expect(f.parts).toHaveLength(8);
  }, 30_000);
});

describe('manga ouverts : Gantz, JoJolion, The JOJOLands', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ont leur page de manga, les autres manga non', () => {
    expect([30564, 55515, 138072].map(isOpenManga)).toEqual([true, true, true]);
    expect(isOpenManga(30872)).toBe(false); // Stardust Crusaders (manga) : son top se fait sur l'anime.
    expect(workType(55515)).toBe('MANGA');
    expect(workPath(138072)).toBe('/manga/138072');
    expect(workPath(384)).toBe('/anime/384');
    expect(JOJO_MANGA_PARTS.map((m) => m.jojoPart)).toEqual([8, 9]);
    // L'anime Gantz renvoie à son manga.
    expect(openMangaAmong([30564])?.name).toBe('Gantz');
    expect(openMangaAmong([30872, 31517])).toBeUndefined();
  });

  /** Gantz sur AniList (relevé en décembre 2026) : le manga, la série de 2004, sa suite et le film. */
  function stubGantz() {
    const n = (id: number, type: string, format: string, title: string, year: number) => ({ id, type, format, title: { english: title }, startDate: { year } });
    const manga = {
      ...n(30564, 'MANGA', 'MANGA', 'Gantz', 2000),
      relations: {
        edges: [
          { relationType: 'ADAPTATION', node: n(21496, 'ANIME', 'MOVIE', 'GANTZ:O', 2016) },
          { relationType: 'ADAPTATION', node: n(384, 'ANIME', 'TV', 'Gantz', 2004) },
          { relationType: 'ADAPTATION', node: n(395, 'ANIME', 'TV', 'Gantz 2nd Stage', 2004) },
          { relationType: 'ADAPTATION', node: n(9999, 'ANIME', 'MUSIC', 'Clip', 2005) },
          { relationType: 'SPIN_OFF', node: n(97920, 'MANGA', 'MANGA', 'Gantz:G', 2015) },
        ],
      },
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { Media: manga } }), { status: 200 })));
  }

  it('le top de Gantz se fait sur le manga, avec les anime qui l’adaptent, du plus ancien au plus récent', async () => {
    clearAniListCache();
    resetRateLimitForTests();
    stubGantz();
    const w = await getMangaWork(30564);
    expect(w.rootId).toBe(30564);
    expect(w.seasons.map((s) => s.id)).toEqual([30564, 384, 395, 21496]);
    expect(w.title).toBeUndefined();
  }, 30_000);
});
