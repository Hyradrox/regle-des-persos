/** JoJo : découpage par partie (chaîne réelle d'AniList, relevée en décembre 2026). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAniListCache, resetRateLimitForTests } from '../src/anilist/client';
import { getFranchise, jojoPart, type Franchise, type SeasonInfo } from '../src/anilist/franchise';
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
    expect(f.parts).toHaveLength(6);
  }, 30_000);
});
