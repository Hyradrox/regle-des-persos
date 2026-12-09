/** Français : titres (Wikidata) et présentations (Wikipédia), fetch simulé. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capitalize, clearFrenchCache, frenchInfos, frenchQuery, frenchSummary, googleTranslateUrl, parseFrench, withFrenchTitles } from '../src/anilist/french';

const WP = 'https://fr.wikipedia.org/wiki/';
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sparql = (rows: Record<string, string>[]) => reply({ results: { bindings: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { value: v }]))) } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  clearFrenchCache();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fonctions pures', () => {
  it('requête : bonne propriété AniList selon le type, identifiants entiers seulement', () => {
    expect(frenchQuery('ANIME', [21, 813])).toContain('wdt:P8729');
    expect(frenchQuery('MANGA', [30002])).toContain('wdt:P8731');
    expect(frenchQuery('ANIME', [21.7])).toContain('"21"');
  });

  it('article de l’œuvre avant celui de l’œuvre d’origine ; majuscule initiale', () => {
    const m = parseFrench([
      { al: { value: '16498' }, fr: { value: "saison 1 de L'Attaque des Titans" }, parentArticle: { value: `${WP}L%27Attaque_des_Titans` } },
      { al: { value: '813' }, fr: { value: 'Dragon Ball Z' }, article: { value: `${WP}Dragon_Ball_Z` }, parentArticle: { value: `${WP}Dragon_Ball` } },
      { al: { value: '21459' } },
    ]);
    expect(m.get(16498)).toEqual({ title: "Saison 1 de L'Attaque des Titans", article: "L'Attaque_des_Titans" });
    expect(m.get(813)).toEqual({ title: 'Dragon Ball Z', article: 'Dragon_Ball_Z' });
    expect(m.get(21459)).toEqual({ title: null, article: null });
    expect(capitalize('  éternels ')).toBe('Éternels');
  });

  it('lien Google Traduction : texte encodé, longueur bornée', () => {
    const url = googleTranslateUrl('A & B '.repeat(2000));
    expect(url.startsWith('https://translate.google.com/?sl=en&tl=fr&op=translate&text=A%20%26%20B')).toBe(true);
    expect(decodeURIComponent(url.split('text=')[1]).length).toBe(4500);
  });
});

describe('requêtes', () => {
  it('titres français en une requête, mis en cache (y compris « rien trouvé »)', async () => {
    fetchMock.mockResolvedValue(sparql([{ al: '199', fr: 'Le Voyage de Chihiro' }]));
    const items = [
      { id: 199, type: 'ANIME' as const, title: 'Spirited Away' },
      { id: 21459, type: 'ANIME' as const, title: 'My Hero Academia' },
    ];
    expect((await withFrenchTitles(items)).map((i) => i.title)).toEqual(['Le Voyage de Chihiro', 'My Hero Academia']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/^https:\/\/query\.wikidata\.org\/sparql\?format=json&query=/);
    await withFrenchTitles(items);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Wikidata indisponible : on garde les titres d’AniList, sans erreur', async () => {
    fetchMock.mockResolvedValue(new Response('<html>502 Bad Gateway</html>', { status: 502 }));
    expect(await frenchInfos('ANIME', [1])).toEqual(new Map());
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await withFrenchTitles([{ id: 2, type: 'MANGA', title: 'Berserk' }]))[0].title).toBe('Berserk');
  });

  it('présentation Wikipédia ; page d’homonymie ou absente : rien', async () => {
    fetchMock.mockResolvedValueOnce(reply({ type: 'standard', extract: 'One Piece est une série de mangas…', content_urls: { desktop: { page: `${WP}One_Piece` } } }));
    expect(await frenchSummary('One_Piece')).toEqual({ text: 'One Piece est une série de mangas…', url: `${WP}One_Piece` });
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://fr.wikipedia.org/api/rest_v1/page/summary/One_Piece');
    fetchMock.mockResolvedValueOnce(reply({ type: 'disambiguation', extract: 'Plusieurs sens', content_urls: { desktop: { page: `${WP}X` } } }));
    expect(await frenchSummary('X')).toBeNull();
    fetchMock.mockResolvedValueOnce(reply({}, 404));
    expect(await frenchSummary('Absent')).toBeNull();
  });
});
