/** Client AniList : conversion des données, cache, file d'attente, limite de débit (fetch simulé). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AniListError, clearAniListCache, getMedia, isTvSequel, onAniListWait, RateLimitError, resetRateLimitForTests, searchMedia } from '../src/anilist/client';
import { DEFAULT_CHARACTER, DEFAULT_COVER, displayTitle, formatLabel, plainText, safeImage, toCharacter } from '../src/anilist/map';

const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx813.png';

function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

const page = (media: unknown[]) => ({ data: { Page: { pageInfo: { hasNextPage: true, currentPage: 1 }, media } } });
const dbz = { id: 813, type: 'ANIME', title: { romaji: 'Dragon Ball Z', english: null, native: 'ドラゴンボールZ' }, coverImage: { large: COVER }, format: 'TV', startDate: { year: 1989 }, genres: ['Action', 'Hentai'], averageScore: 82 };

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clearAniListCache();
  resetRateLimitForTests();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('conversion', () => {
  it('titre : anglais, sinon romaji, sinon japonais', () => {
    expect(displayTitle({ english: 'Attack on Titan', romaji: 'Shingeki no Kyojin' })).toBe('Attack on Titan');
    expect(displayTitle({ english: null, romaji: 'Shingeki no Kyojin' })).toBe('Shingeki no Kyojin');
    expect(displayTitle({ native: '進撃の巨人' })).toBe('進撃の巨人');
  });

  it('images : seulement celles d’AniList', () => {
    expect(safeImage(COVER, DEFAULT_COVER)).toBe(COVER);
    expect(safeImage('https://pistage.example/x.png', DEFAULT_COVER)).toBe(DEFAULT_COVER);
    expect(safeImage('https://s4.anilist.co/x".png', DEFAULT_COVER)).toBe(DEFAULT_COVER);
    expect(safeImage(null, DEFAULT_COVER)).toBe(DEFAULT_COVER);
  });

  it('résumé : HTML retiré, jamais interprété', () => {
    expect(plainText('Goku<br><br>protects <i>Earth</i> &amp; more.<script>alert(1)</script>')).toBe('Goku\n\nprotects Earth & more.alert(1)');
  });

  it('personnage sans image ni nom complet', () => {
    expect(toCharacter({ role: 'MAIN', node: { id: 5, name: { full: null, native: '悟空' }, image: null } })).toEqual({ id: 5, name: '悟空', nativeName: '悟空', image: DEFAULT_CHARACTER, role: 'MAIN' });
    expect(formatLabel('MOVIE')).toBe('Film');
  });
});

describe('requêtes', () => {
  it('recherche : filtre adulte demandé, genre « Hentai » masqué, résultat mis en cache', async () => {
    fetchMock.mockResolvedValue(reply(page([dbz])));
    const r = await searchMedia({ type: 'ANIME', search: 'dragon ball' });
    expect(r.items[0]).toMatchObject({ id: 813, title: 'Dragon Ball Z', image: COVER, year: 1989, genres: ['Action'] });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string) as { query: string; variables: Record<string, unknown> };
    expect(sent.query).toContain('isAdult: false');
    expect(sent.variables).toMatchObject({ type: 'ANIME', search: 'dragon ball', sort: ['SEARCH_MATCH'] });
    await searchMedia({ type: 'ANIME', search: 'dragon ball' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('détail ; détection des saisons suivantes', async () => {
    fetchMock.mockResolvedValueOnce(reply({ data: { Media: { ...dbz, description: 'A<br>B', episodes: 291, status: 'FINISHED', bannerImage: null } } }));
    const m = await getMedia(813);
    expect(m).toMatchObject({ id: 813, episodes: 291, description: 'A\nB', genres: ['Action'] });
    // Suite TV : la préquelle est une série TV (pas un film ni une OVA).
    expect(isTvSequel([{ relationType: 'PREQUEL', node: { type: 'ANIME', format: 'TV' } }])).toBe(true);
    expect(isTvSequel([{ relationType: 'PREQUEL', node: { type: 'ANIME', format: 'OVA' } }])).toBe(false);
  });

  it('œuvre introuvable ou réservée aux adultes : null', async () => {
    fetchMock.mockResolvedValue(reply({ data: { Media: null }, errors: [{ message: 'Not Found.', status: 404 }] }, 404));
    expect(await getMedia(1)).toBeNull();
  });

  it('une seule requête à la fois', async () => {
    let active = 0;
    let max = 0;
    fetchMock.mockImplementation(async () => {
      active += 1;
      max = Math.max(max, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return reply(page([]));
    });
    await Promise.all([1, 2, 3].map((n) => searchMedia({ type: 'ANIME', search: `x${n}` })));
    expect(max).toBe(1);
  });

  it('limite dépassée : on patiente (l’écran est prévenu) puis on réessaie ; message clair au-delà de 70 s', async () => {
    vi.useFakeTimers();
    const waits: (number | null)[] = [];
    const off = onAniListWait((until) => waits.push(until));
    fetchMock.mockResolvedValueOnce(reply({}, 429, { 'Retry-After': '50' })).mockResolvedValueOnce(reply(page([dbz])));
    const p = searchMedia({ type: 'ANIME', search: 'retry' });
    await vi.advanceTimersByTimeAsync(50_100);
    expect((await p).items).toHaveLength(1);
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThan(Date.now() - 1000);
    expect(waits[1]).toBeNull();
    off();

    fetchMock.mockResolvedValueOnce(reply({}, 429, { 'Retry-After': '120' }));
    const err = await searchMedia({ type: 'ANIME', search: 'trop' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(120);
  });

  it('réseau coupé ou erreur de l’API : message clair', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(searchMedia({ type: 'MANGA', search: 'a' })).rejects.toBeInstanceOf(AniListError);
    fetchMock.mockResolvedValueOnce(reply({ errors: [{ message: 'boom', status: 500 }] }, 500));
    await expect(searchMedia({ type: 'MANGA', search: 'b' })).rejects.toBeInstanceOf(AniListError);
  });
});
