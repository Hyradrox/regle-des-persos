/** Anime complet : chaîne des saisons et fusion des personnages. */
import { describe, expect, it, vi } from 'vitest';
import { clearAniListCache, resetRateLimitForTests } from '../src/anilist/client';
import { characterPlan, collectNodes, fetchCharacters, franchiseCharactersQuery, franchiseSummary, franchiseTitle, mergeCharacters, walkChain } from '../src/anilist/franchise';
import type { CharacterNode } from '../src/types';

type Edge = { relationType: string; to: number };
/** Petit graphe d'œuvres : id → format, année et liens. */
const GRAPH: Record<number, { format: string; year: number; edges: Edge[] }> = {
  // Une série : OVA préquelle (à ignorer), S1 → film → S2 → S3, plus un film annexe (SIDE_STORY).
  1: { format: 'TV', year: 2013, edges: [{ relationType: 'PREQUEL', to: 9 }, { relationType: 'SEQUEL', to: 2 }, { relationType: 'SIDE_STORY', to: 8 }] },
  2: { format: 'MOVIE', year: 2015, edges: [{ relationType: 'PREQUEL', to: 1 }, { relationType: 'SEQUEL', to: 3 }] },
  3: { format: 'TV', year: 2017, edges: [{ relationType: 'PREQUEL', to: 2 }, { relationType: 'SEQUEL', to: 4 }] },
  4: { format: 'ONA', year: 2019, edges: [{ relationType: 'PREQUEL', to: 3 }] },
  8: { format: 'MOVIE', year: 2014, edges: [] },
  9: { format: 'OVA', year: 2012, edges: [{ relationType: 'SEQUEL', to: 1 }] },
};

const node = (id: number) => ({ id, type: 'ANIME', format: GRAPH[id].format, title: { romaji: `Saison ${id}` }, startDate: { year: GRAPH[id].year } });
/** Répond comme AniList : l'œuvre et ses liens sur `depth` niveaux. */
function nested(id: number, depth: number): Parameters<typeof collectNodes>[0] {
  return { ...node(id), relations: depth ? { edges: GRAPH[id].edges.map((e) => ({ relationType: e.relationType, node: nested(e.to, depth - 1) })) } : undefined };
}

describe('chaîne des saisons', () => {
  it('depuis la saison 3 : remonte à la saison 1, ignore l’OVA et le film annexe, garde le film qui relie deux saisons', async () => {
    const known = new Map();
    const loads: number[] = [];
    const f = await walkChain(3, known, async (id) => {
      loads.push(id);
      collectNodes(nested(id, 1), known);
    });
    expect(f.rootId).toBe(1);
    expect(f.seasons.map((s) => s.id)).toEqual([1, 2, 3, 4]);
    expect(f.seasons.map((s) => s.format)).toEqual(['TV', 'MOVIE', 'TV', 'ONA']);
    expect(loads.length).toBeLessThanOrEqual(6);
  });

  it('les liens sur 3 niveaux évitent des requêtes', async () => {
    const known = new Map();
    let calls = 0;
    await walkChain(1, known, async (id) => {
      calls += 1;
      collectNodes(nested(id, 3), known);
    });
    expect(calls).toBe(2); // S1 (voit jusqu'à S3), puis S3 pour connaître la suite de S4… et c'est tout
  });

  it('AniList renvoie des liens vides au-delà de 2 niveaux : ils ne remplacent pas les vrais', async () => {
    // Comme l'API réelle : au 3e niveau, « relations » existe mais sa liste est vide.
    const truncated = (id: number, depth: number): Parameters<typeof collectNodes>[0] => ({
      ...node(id),
      relations: { edges: depth >= 2 ? [] : GRAPH[id].edges.map((e) => ({ relationType: e.relationType, node: truncated(e.to, depth + 1) })) },
    });
    const known = new Map();
    const loads: number[] = [];
    const f = await walkChain(3, known, async (id) => {
      loads.push(id);
      collectNodes(truncated(id, 0), known);
    });
    expect(f.rootId).toBe(1);
    expect(f.seasons.map((s) => s.id)).toEqual([1, 2, 3, 4]);
  });

  it('anime sans suite : une seule saison', async () => {
    const known = new Map();
    const f = await walkChain(8, known, async (id) => collectNodes(nested(id, 1), known));
    expect(f).toMatchObject({ rootId: 8, seasons: [{ id: 8 }] });
  });

  it('titre de l’anime complet', () => {
    expect(franchiseTitle("Saison 1 de L'Attaque des Titans")).toBe("L'Attaque des Titans");
    expect(franchiseTitle('saison 2 d’Haikyu!!')).toBe('Haikyu!!');
    expect(franchiseTitle('Dragon Ball Z')).toBe('Dragon Ball Z');
  });
});

describe('fusion des personnages', () => {
  const c = (id: number, role: CharacterNode['role'], favourites: number): CharacterNode => ({ id, name: `P${id}`, nativeName: null, image: '', role, favourites });

  it('un seul exemplaire, rôle le plus important, principaux d’abord puis par popularité', () => {
    const merged = mergeCharacters([
      [c(1, 'MAIN', 100), c(2, 'SUPPORTING', 500), c(3, 'BACKGROUND', 1)],
      [c(2, 'MAIN', 400), c(4, 'SUPPORTING', 50), c(1, 'SUPPORTING', 120)],
    ]);
    expect(merged.map((x) => [x.id, x.role, x.favourites])).toEqual([
      [2, 'MAIN', 500],
      [1, 'MAIN', 120],
      [4, 'SUPPORTING', 50],
      [3, 'BACKGROUND', 1],
    ]);
  });

  it('requête groupée : chaque œuvre avec sa page, les pages suivantes connues', async () => {
    clearAniListCache();
    resetRateLimitForTests();
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const { variables } = JSON.parse(init.body) as { variables: Record<string, number> };
      const edges = (base: number, page: number) => [0, 1].map((k) => ({ role: k ? 'SUPPORTING' : 'MAIN', node: { id: base + k + page * 10, name: { full: `P${base + k}` }, image: { large: 'https://s4.anilist.co/x.png' }, favourites: 10 - k } }));
      return new Response(JSON.stringify({ data: { s0: { characters: { pageInfo: { hasNextPage: variables.p0 < 2 }, edges: edges(100, variables.p0) } }, s1: { characters: { pageInfo: { hasNextPage: false }, edges: edges(100, variables.p1) } } } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await fetchCharacters([
      [11, 1],
      [12, 1],
    ]);
    expect(r.items).toHaveLength(2); // mêmes personnages dans les deux œuvres : fusionnés
    expect(r.next).toEqual([[11, 2]]);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body) as { query: string; variables: Record<string, number> };
    expect(body.variables).toEqual({ s0: 11, p0: 1, s1: 12, p1: 1 });
    expect(body.query).toContain('s1: Media(id: $s1) { characters(page: $p1');
    vi.unstubAllGlobals();
    expect(franchiseCharactersQuery(3).match(/Media\(id:/g)).toHaveLength(3);
  });

  it('plan de chargement : la première saison et le manga d’abord, le reste à la demande', () => {
    const season = (id: number) => ({ id, title: `S${id}`, format: 'TV', year: 2000 + id, image: '' });
    const manga = { id: 99, title: 'M', format: 'MANGA', year: 1990, image: '' };
    // L'Attaque des Titans : 6 saisons et le manga → 2 œuvres d'abord au lieu de 7.
    expect(characterPlan({ rootId: 1, seasons: [1, 2, 3, 4, 5, 6].map(season), sources: [manga] })).toEqual({ first: [1, 99], rest: [2, 3, 4, 5, 6] });
    // Sans manga : la première et la dernière saison.
    expect(characterPlan({ rootId: 1, seasons: [1, 2, 3].map(season) })).toEqual({ first: [1, 3], rest: [2] });
    expect(characterPlan({ rootId: 7, seasons: [season(7)] })).toEqual({ first: [7], rest: [] });
  });
});

describe('manga d’origine', () => {
  type Raw = Parameters<typeof collectNodes>[0];
  const work = (id: number, type: string, format: string, romaji: string, edges: { relationType: string; node: Raw }[] = []): Raw => ({ id, type, format, title: { romaji }, startDate: { year: 2000 }, relations: { edges } });
  const source = (node: Raw) => ({ relationType: 'SOURCE', node });

  it('garde le manga au titre proche ; écarte recueil, light novel annexe et one shot (One Piece)', async () => {
    const known = new Map();
    const root = work(21, 'ANIME', 'TV', 'ONE PIECE', [
      source(work(96427, 'MANGA', 'NOVEL', 'ONE PIECE: Loguetown-hen')),
      source(work(30013, 'MANGA', 'MANGA', 'ONE PIECE')),
      source(work(30793, 'MANGA', 'MANGA', 'WANTED! Oda Eiichiro Tanpenshuu')),
      source(work(134184, 'MANGA', 'ONE_SHOT', 'Romance Dawn')),
    ]);
    const f = await walkChain(21, known, async () => collectNodes(root, known));
    expect(f.sources?.map((s) => s.id)).toEqual([30013]);
    expect(f.seasons[0].sourceIds).toEqual([30013]);
    expect(franchiseSummary(f)).toEqual({ seasons: null, manga: 'avec le manga' });
    expect(characterPlan(f).first).toEqual([21, 30013]);
  });

  it('un seul manga lié, même au titre différent : gardé ; sinon le light novel', async () => {
    const known = new Map();
    const a = work(1, 'ANIME', 'TV', 'Demon Slayer', [source(work(2, 'MANGA', 'MANGA', 'Kimetsu no Yaiba'))]);
    expect((await walkChain(1, known, async () => collectNodes(a, known))).sources?.map((s) => s.id)).toEqual([2]);
    const known2 = new Map();
    const b = work(3, 'ANIME', 'TV', 'Re:Zero kara Hajimeru Isekai Seikatsu', [source(work(4, 'MANGA', 'NOVEL', 'Re:Zero kara Hajimeru Isekai Seikatsu'))]);
    const f = await walkChain(3, known2, async () => collectNodes(b, known2));
    expect(f.sources?.map((s) => s.id)).toEqual([4]);
    expect(franchiseSummary(f).manga).toBe('avec le light novel');
  });

});
