/** Jeux vidéo : le relais IGDB (supabase/functions/jeux) et la mise en forme côté site. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRequest, cleanSearch, handle } from '../supabase/functions/jeux';
import { gamesWithCharacters, toGameCard, toGameCharacter } from '../src/jeux/client';

describe('relais IGDB : seulement les demandes prévues', () => {
  it('jeux populaires : jeux principaux, 50 par page', () => {
    const r = buildRequest({ op: 'populaires', page: 2 });
    expect(r?.endpoint).toBe('games');
    expect(r?.body).toContain('sort total_rating_count desc');
    expect(r?.body).toContain('offset 50;');
    expect(r?.body).toContain('game_type = (0,8,9,10)');
    expect(buildRequest({ op: 'populaires', page: 2, tri: 'notes' })?.body).toContain('sort total_rating desc');
  });

  it('personnages d’un jeu, jeux avec personnages, un jeu', () => {
    expect(buildRequest({ op: 'persos', jeu: 1942, page: 1 })?.body).toContain('where games = (1942)');
    expect(buildRequest({ op: 'avec_persos', ids: [1, 2, 3] })?.body).toContain('where games = (1,2,3)');
    expect(buildRequest({ op: 'jeu', id: 1942 })?.body).toContain('where id = 1942');
  });

  it('refuse le reste : opération inconnue, nombres hors limites, requête libre', () => {
    expect(buildRequest({ op: 'brut', body: 'fields *;' })).toBeNull();
    expect(buildRequest({ op: 'populaires', page: 0 })).toBeNull();
    expect(buildRequest({ op: 'jeu', id: 1.5 })).toBeNull();
    expect(buildRequest({ op: 'avec_persos', ids: [] })).toBeNull();
    expect(buildRequest({ op: 'avec_persos', ids: Array.from({ length: 51 }, (_, i) => i + 1) })).toBeNull();
    expect(buildRequest(null)).toBeNull();
  });

  it('recherche : guillemets et caractères de contrôle retirés (pas d’injection)', () => {
    expect(cleanSearch('zelda"; fields *; where id > 0; "')).toBe('zelda ; fields *; where id > 0;');
    expect(buildRequest({ op: 'recherche', q: 'a"b' })?.body).toContain('search "a b";');
    expect(cleanSearch('x')).toBeNull();
    expect(cleanSearch(42)).toBeNull();
  });
});

describe('relais IGDB : serveur', () => {
  afterEach(() => vi.unstubAllGlobals());
  const SUPABASE = 'https://projet.supabase.co';
  const env = (k: string) => ({ IGDB_CLIENT_ID: 'id', IGDB_CLIENT_SECRET: 'secret', SUPABASE_URL: SUPABASE })[k];
  /** Jeton de session d'un membre (accepté par le faux service de connexion ci-dessous). */
  const MEMBER = 'Bearer aaa.membre.ccc';
  const post = (body: unknown, auth = MEMBER) => new Request('https://x/functions/v1/jeux', { method: 'POST', headers: { Authorization: auth, apikey: 'sb_publishable_x' }, body: JSON.stringify(body) });
  /** Faux service de connexion de Supabase : seul MEMBER est un membre. */
  const authServer = (url: string, init?: RequestInit) => {
    if (!url.startsWith(`${SUPABASE}/auth/v1/user`)) return null;
    const h = init?.headers as Record<string, string>;
    expect(h.apikey).toBe('sb_publishable_x');
    return h.Authorization === MEMBER ? new Response(JSON.stringify({ id: 'u1' })) : new Response('{}', { status: 401 });
  };

  it('réservé aux membres connectés : pas de jeton, la clé publique seule ou un faux jeton → 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => authServer(url, init) ?? new Response('[]')),
    );
    expect((await handle(new Request('https://x', { method: 'POST', body: '{}' }), env)).status).toBe(401);
    expect((await handle(post({ op: 'jeu', id: 1 }, 'Bearer sb_publishable_x'), env)).status).toBe(401);
    expect((await handle(post({ op: 'jeu', id: 1 }, 'Bearer faux.jeton.zzz'), env)).status).toBe(401);
    expect((await handle(post({ op: 'jeu', id: 1 }), (k) => (k === 'SUPABASE_URL' ? undefined : env(k)))).status).toBe(401);
  });

  it('clé absente : 503 (le site dit « à installer ») ; demande invalide : 400 ; préflight CORS', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => authServer(url, init) ?? new Response('[]')),
    );
    expect((await handle(post({ op: 'jeu', id: 1 }), (k) => (k === 'SUPABASE_URL' ? SUPABASE : undefined))).status).toBe(503);
    expect((await handle(post({ op: 'brut' }), env)).status).toBe(400);
    const pre = await handle(new Request('https://x', { method: 'OPTIONS' }), env);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('ID client ou secret refusés par Twitch : 502 « twitch_refuse » (dit à l’administrateur)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => authServer(url, init) ?? (url.startsWith('https://id.twitch.tv') ? new Response('{"message":"invalid client secret"}', { status: 403 }) : new Response('[]'))),
    );
    const res = await handle(post({ op: 'populaires', page: 1 }), (k) => (k === 'IGDB_CLIENT_SECRET' ? 'faux' : env(k)));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'twitch_refuse' });
  });

  it('demande un jeton Twitch une fois, le réutilise, et le renouvelle s’il est refusé', async () => {
    const calls: string[] = [];
    let igdbCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const member = authServer(url, init);
        if (member) return member;
        calls.push(url.split('?')[0]);
        if (url.startsWith('https://id.twitch.tv')) return new Response(JSON.stringify({ access_token: `t${calls.length}`, expires_in: 3600 }));
        igdbCalls += 1;
        expect((init.headers as Record<string, string>)['Client-ID']).toBe('id');
        if (igdbCalls === 2) return new Response('expiré', { status: 401 });
        return new Response(JSON.stringify([{ id: 1, name: 'Jeu' }]));
      }),
    );
    expect((await handle(post({ op: 'jeu', id: 1 }), env)).status).toBe(200);
    expect(await (await handle(post({ op: 'jeu', id: 2 }), env)).json()).toEqual([{ id: 1, name: 'Jeu' }]);
    expect(calls.filter((u) => u.startsWith('https://id.twitch.tv'))).toHaveLength(2); // premier jeton, puis renouvelé après le 401
  });
});

describe('mise en forme', () => {
  it('jeu : identifiant de la base, couverture IGDB, année, genres en français', () => {
    const g = toGameCard({ id: 1942, name: 'The Witcher 3', cover: { image_id: 'co1wyy' }, first_release_date: 1431993600, genres: [{ name: 'Role-playing (RPG)' }], total_rating: 92.6 });
    expect(g).toMatchObject({ id: 1_000_001_942, type: 'JEU', year: 2015, genres: ['Jeu de rôle'], score: 93, image: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg' });
  });

  it('personnage sans portrait : image par défaut ; identifiant de la base', () => {
    const c = toGameCharacter({ id: 7, name: 'Geralt' });
    expect(c.id).toBe(1_000_000_007);
    expect(c.image).toContain('s4.anilist.co');
    expect(toGameCharacter({ id: 8, name: 'X', mug_shot: { image_id: '../evil' } }).image).toContain('s4.anilist.co');
  });

  it('jeux avec personnages : seulement ceux demandés', async () => {
    const call = vi.fn(async () => [{ id: 1, games: [10, 99] }, { id: 2, games: [20] }]);
    expect([...(await gamesWithCharacters(call, [10, 20, 30]))].sort()).toEqual([10, 20]);
  });
});
