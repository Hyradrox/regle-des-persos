/** Jeux vidéo sans compte : Wikidata et Wikipédia (réponses simulées), et la liste des jeux connus. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHARACTER, DEFAULT_COVER } from '../src/anilist/map';
import { isAllowedImage } from '../src/domain/rules';
import { fromWikidata, universeOf } from '../src/domain/universe';
import { getWikidataGame, loadSnapshot, searchWikidataGames, snapshotPage, wikidataCharacters } from '../src/jeux/wikidata';

const IMG = (name: string) => `https://upload.wikimedia.org/wikipedia/en/a/ab/${name}.png`;
const item = (q: number, label: string, extra: Record<string, unknown> = {}) => ({ id: `Q${q}`, labels: { fr: { value: label } }, ...extra });
const ref = (q: number) => ({ mainsnak: { datavalue: { value: { id: `Q${q}` } } } });

const ENTITIES: Record<string, unknown> = {
  Q100: item(100, 'Zelda Breath', {
    descriptions: { fr: { value: 'jeu vidéo de 2017' } },
    sitelinks: { enwiki: { title: 'Zelda BotW' }, frwiki: { title: 'Zelda BotW (jeu)' } },
    claims: { P31: [ref(7889)], P674: [ref(201)], P178: [ref(300)], P400: [ref(301)], P136: [ref(302)], P577: [{ mainsnak: { datavalue: { value: { time: '+2017-03-03T00:00:00Z' } } } }] },
  }),
  Q101: { id: 'Q101', labels: { mul: { value: 'Fortnite' } }, sitelinks: {}, claims: { P154: [{ mainsnak: { datavalue: { value: 'Fortnite Logo.svg' } } }] } },
  Q201: item(201, 'Link', { sitelinks: { enwiki: { title: 'Link (Zelda)' }, frwiki: { title: 'Link' }, dewiki: { title: 'Link' } } }),
  Q202: item(202, 'Ganon', { sitelinks: { enwiki: { title: 'Ganon' } } }),
  Q203: item(203, 'Garde inconnu', { sitelinks: {} }),
  Q300: item(300, 'Nintendo'),
  Q301: item(301, 'Nintendo Switch'),
  Q302: item(302, 'action-aventure'),
};

function fakeFetch(url: string): Response {
  const u = new URL(url);
  const p = u.searchParams;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  expect(p.get('origin')).toBe('*');
  if (u.hostname === 'www.wikidata.org' && p.get('action') === 'wbgetentities') {
    const ids = String(p.get('ids')).split('|');
    // Comme Wikidata : les propriétés seulement si elles sont demandées.
    const shape = (e: Record<string, unknown>) => (String(p.get('props')).includes('claims') ? e : { ...e, claims: undefined });
    return json({ entities: Object.fromEntries(ids.map((id) => [id, ENTITIES[id] ? shape(ENTITIES[id] as Record<string, unknown>) : { id, missing: '' }])) });
  }
  if (u.hostname === 'www.wikidata.org' && p.get('action') === 'wbgetclaims') {
    const e = ENTITIES[String(p.get('entity'))] as { claims?: Record<string, unknown> } | undefined;
    return json({ claims: { [String(p.get('property'))]: e?.claims?.[String(p.get('property'))] ?? [] } });
  }
  if (u.hostname === 'www.wikidata.org' && p.get('list') === 'search') {
    const q = String(p.get('srsearch'));
    if (q.includes('haswbstatement:P1441=Q100')) return json({ query: { search: [{ title: 'Q203' }, { title: 'Q202' }], searchinfo: { totalhits: 2 } } });
    if (q.includes('haswbstatement:P31=Q7889')) return json({ query: { search: [{ title: 'Q101' }, { title: 'Q100' }], searchinfo: { totalhits: 2 } } });
    return json({ query: { search: [], searchinfo: { totalhits: 0 } } });
  }
  if (u.hostname === 'en.wikipedia.org') {
    const titles = String(p.get('titles')).split('|');
    const pages = titles.map((t) => ({ title: t, ...(t === 'Ganon' ? {} : { thumbnail: { source: `${IMG(t.replace(/\W/g, '_'))}?utm_source=x` } }) }));
    return json({ query: { pages: Object.fromEntries(pages.map((pg, i) => [String(i + 1), pg])) } });
  }
  if (u.hostname === 'commons.wikimedia.org') {
    return json({ query: { pages: { '-1': { title: 'File:Fortnite Logo.svg', imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Fortnite_Logo.svg/400px-Fortnite_Logo.svg.png?utm=1' }] } } } });
  }
  return new Response('{}', { status: 404 });
}

describe('jeux vidéo par Wikidata', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => fakeFetch(url)),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fiche d’un jeu : titre français, développeur, plateformes, genre, année, image de l’article', async () => {
    const g = await getWikidataGame(100);
    expect(g).toMatchObject({
      id: fromWikidata(100),
      type: 'JEU',
      title: 'Zelda Breath',
      year: 2017,
      developers: ['Nintendo'],
      platforms: ['Nintendo Switch'],
      genres: ['action-aventure'],
      description: 'jeu vidéo de 2017',
      articleFr: 'Zelda BotW (jeu)',
      image: IMG('Zelda_BotW'),
    });
  });

  it('recherche : les plus connus d’abord ; année de la description ; sans image d’article, l’image de la fiche (Commons)', async () => {
    const list = await searchWikidataGames('zel"da');
    expect(list.map((g) => g.title)).toEqual(['Zelda Breath', 'Fortnite']);
    expect(list[0].year).toBe(2017);
    expect(list[1].image).toBe('https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Fortnite_Logo.svg/400px-Fortnite_Logo.svg.png');
    // Les propriétés (lourdes) ne sont demandées que pour le jeu sans image d'article.
    const calls = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).searchParams);
    const withClaims = calls.filter((p) => p.get('action') === 'wbgetentities' && p.get('props')?.includes('claims'));
    expect(withClaims.map((p) => p.get('ids'))).toEqual(['Q101']);
    expect(await searchWikidataGames('z')).toEqual([]);
  });

  it('personnages : les principaux d’abord, puis les plus connus ; image par défaut sans article', async () => {
    const { items, hasNext } = await wikidataCharacters(100, 1);
    expect(items.map((c) => c.name)).toEqual(['Link', 'Ganon', 'Garde inconnu']);
    expect(items[0]).toMatchObject({ id: fromWikidata(201), role: 'MAIN', image: IMG('Link__Zelda_') });
    expect(items[1].image).toBe(DEFAULT_CHARACTER); // pas d'image dans l'article
    expect(items[2].image).toBe(DEFAULT_CHARACTER); // pas d'article
    expect(items.every((c) => universeOf(c.id) === 'jeux')).toBe(true);
    expect(hasNext).toBe(false);
  });

  it('fiche inexistante, ou qui n’est pas un jeu vidéo : null', async () => {
    expect(await getWikidataGame(999)).toBeNull();
    expect(await getWikidataGame(300)).toBeNull(); // Nintendo
  });
});

describe('liste des jeux connus (src/jeux/wikidata-jeux.json)', () => {
  it('des centaines de jeux, valides, sans doublon ; images autorisées', async () => {
    const all = await loadSnapshot();
    expect(all.length).toBeGreaterThan(500);
    expect(new Set(all.map((g) => g[0])).size).toBe(all.length);
    for (const [q, titre, annee, popularite, persos, image] of all) {
      expect(q).toBeGreaterThan(0);
      expect(q).toBeLessThan(500_000_000);
      expect(titre).not.toMatch(/^Q\d+$/); // un vrai titre, pas l'identifiant
      expect(annee === null || (annee > 1950 && annee < 2100)).toBe(true);
      expect(popularite).toBeGreaterThan(0);
      expect(persos).toBeGreaterThanOrEqual(0);
      if (image) expect(isAllowedImage(image)).toBe(true);
    }
  });

  it('pages de 50 : du plus connu au moins connu, ou du plus récent ; le défilé garde ceux qui ont des personnages', async () => {
    const p1 = await snapshotPage(1, 'populaires', false);
    expect(p1.items).toHaveLength(50);
    expect(p1.hasNext).toBe(true);
    const all = await loadSnapshot();
    expect(p1.items[0].title).toBe(all[0][1]);
    const recent = await snapshotPage(1, 'recents', false);
    const years = recent.items.map((g) => g.year ?? 0);
    expect(years).toEqual([...years].sort((a, b) => b - a));
    const defile = await snapshotPage(1, 'populaires', true);
    const byQ = new Map(all.map((g) => [fromWikidata(g[0]), g]));
    expect(defile.items.every((g) => (byQ.get(g.id)?.[4] ?? 0) >= 3)).toBe(true);
    expect(defile.items.every((g) => g.image === DEFAULT_COVER || isAllowedImage(g.image))).toBe(true);
  });
});
