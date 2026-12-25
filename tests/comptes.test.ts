/** Comptes de la famille : le relais supabase/functions/comptes (clé secrète gardée chez Supabase). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminHeaders, authError, handle, MIN_PASSWORD, parseRequest, secretKey } from '../supabase/functions/comptes';
import { MIN_PASSWORD as SITE_MIN_PASSWORD } from '../src/domain/rules';
import { DemoBackend, memoryStore } from '../src/backend/demo';

const ID = '0b0b0b0b-0000-4000-8000-00000000000b';
const ADMIN_ID = '0a0a0a0a-0000-4000-8000-00000000000a';
const OTHER_ADMIN = '0c0c0c0c-0000-4000-8000-00000000000c';

describe('relais des comptes : demandes vérifiées', () => {
  it('même longueur minimale de mot de passe que le site', () => {
    expect(MIN_PASSWORD).toBe(SITE_MIN_PASSWORD);
  });

  it('créer : e-mail, mot de passe assez long, pseudo de 1 à 30 caractères', () => {
    expect(parseRequest({ op: 'creer', email: ' Zoe@Famille.FR ', password: 'x'.repeat(10), pseudo: ' Zoé ' })).toEqual({ op: 'creer', email: 'zoe@famille.fr', password: 'x'.repeat(10), pseudo: 'Zoé' });
    expect(parseRequest({ op: 'creer', email: 'zoe', password: 'x'.repeat(10), pseudo: 'Zoé' })).toEqual({ error: 'email_invalide' });
    expect(parseRequest({ op: 'creer', email: 'zoe@famille.fr', password: 'court', pseudo: 'Zoé' })).toEqual({ error: 'mdp_trop_court' });
    expect(parseRequest({ op: 'creer', email: 'zoe@famille.fr', password: 'x'.repeat(10), pseudo: '  ' })).toEqual({ error: 'nom_invalide' });
  });

  it('modifier : un identifiant de compte, et l’e-mail ou le mot de passe', () => {
    expect(parseRequest({ op: 'modifier', id: ID, password: 'nouveau-mdp-1' })).toEqual({ op: 'modifier', id: ID, password: 'nouveau-mdp-1' });
    expect(parseRequest({ op: 'modifier', id: ID, email: 'a@b.fr' })).toEqual({ op: 'modifier', id: ID, email: 'a@b.fr' });
    expect(parseRequest({ op: 'modifier', id: ID })).toEqual({ error: 'requete_invalide' });
    expect(parseRequest({ op: 'modifier', id: '../users', password: 'nouveau-mdp-1' })).toEqual({ error: 'requete_invalide' });
    expect(parseRequest({ op: 'supprimer', id: 'x' })).toEqual({ error: 'requete_invalide' });
    expect(parseRequest({ op: 'tout_effacer' })).toEqual({ error: 'requete_invalide' });
    expect(parseRequest(null)).toEqual({ error: 'requete_invalide' });
  });

  it('clé secrète : la nouvelle d’abord, sinon l’ancienne ; une nouvelle clé n’est pas un jeton', () => {
    expect(secretKey((k) => ({ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_abc"}', SUPABASE_SERVICE_ROLE_KEY: 'eyJ.old.key' })[k])).toBe('sb_secret_abc');
    expect(secretKey((k) => ({ SUPABASE_SECRET_KEYS: 'pas du json', SUPABASE_SERVICE_ROLE_KEY: 'eyJ.old.key' })[k])).toBe('eyJ.old.key');
    expect(secretKey((k) => ({ COMPTES_SECRET_KEY: ' sb_secret_main ' })[k])).toBe('sb_secret_main');
    expect(secretKey(() => undefined)).toBeNull();
    expect(adminHeaders('sb_secret_abc')).not.toHaveProperty('Authorization');
    expect(adminHeaders('eyJ.old.key').Authorization).toBe('Bearer eyJ.old.key');
  });

  it('erreurs du service de connexion traduites', () => {
    expect(authError(422, { error_code: 'email_exists' })).toBe('email_pris');
    expect(authError(422, { msg: 'A user with this email address has already been registered' })).toBe('email_pris');
    expect(authError(422, { error_code: 'weak_password' })).toBe('mdp_faible');
    expect(authError(404, { error_code: 'user_not_found' })).toBe('compte_introuvable');
    expect(authError(500, {})).toBe('comptes_indisponible');
  });
});

describe('relais des comptes : serveur', () => {
  afterEach(() => vi.unstubAllGlobals());
  const SUPABASE = 'https://projet.supabase.co';
  const env = (k: string) => ({ SUPABASE_URL: SUPABASE, SUPABASE_SECRET_KEYS: '{"default":"sb_secret_abc"}' })[k];
  const ADMIN = 'Bearer aaa.admin.ccc';
  const MEMBER = 'Bearer aaa.membre.ccc';
  const post = (body: unknown, auth = ADMIN) => new Request('https://x/functions/v1/comptes', { method: 'POST', headers: { Authorization: auth, apikey: 'sb_publishable_x' }, body: JSON.stringify(body) });

  /** Fausse base et faux service de connexion ; `admin` : réponses du service de connexion. */
  function server(admin: (url: string, init: RequestInit) => Response) {
    const calls: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const headers = init.headers as Record<string, string>;
        if (url === `${SUPABASE}/rest/v1/rpc/admin_check`) {
          expect(headers.apikey).toBe('sb_publishable_x');
          return headers.Authorization === ADMIN ? new Response(JSON.stringify(ADMIN_ID)) : new Response(JSON.stringify({ code: 'P0001', message: 'reserve_admin' }), { status: 400 });
        }
        if (url.startsWith(`${SUPABASE}/rest/v1/profiles`)) return new Response(JSON.stringify([{ is_admin: url.includes(OTHER_ADMIN) }]));
        calls.push({ url, method: init.method ?? 'GET', headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
        return admin(url, init);
      }),
    );
    return calls;
  }

  it('réservé à l’administrateur (la base le dit) : un membre → 403, sans jeton → 401', async () => {
    const calls = server(() => new Response('{}'));
    expect((await handle(post({ op: 'liste' }, MEMBER), env)).status).toBe(403);
    expect((await handle(post({ op: 'liste' }, 'Bearer sb_publishable_x'), env)).status).toBe(401);
    expect((await handle(new Request('https://x', { method: 'POST', body: '{}' }), env)).status).toBe(401);
    expect(calls).toHaveLength(0); // le service de connexion n'a jamais été appelé
  });

  it('clé secrète absente : 503 ; préflight CORS', async () => {
    server(() => new Response('{}'));
    const res = await handle(post({ op: 'liste' }), (k) => (k === 'SUPABASE_URL' ? SUPABASE : undefined));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'comptes_cle' });
    expect((await handle(new Request('https://x', { method: 'OPTIONS' }), env)).headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('liste et création : adresse confirmée d’office, pseudo dans les métadonnées, clé dans apikey', async () => {
    const calls = server((_url, init) =>
      init.method === 'POST'
        ? new Response(JSON.stringify({ id: ID, email: 'zoe@famille.fr', created_at: '2026-12-25T10:00:00Z' }))
        : new Response(JSON.stringify({ users: [{ id: ADMIN_ID, email: 'alex@famille.fr', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: '2026-12-24T20:00:00Z' }] })),
    );
    const list = await handle(post({ op: 'liste' }), env);
    expect(await list.json()).toEqual({ comptes: [{ id: ADMIN_ID, email: 'alex@famille.fr', createdAt: '2026-01-01T00:00:00Z', lastSignInAt: '2026-12-24T20:00:00Z' }] });
    const created = await handle(post({ op: 'creer', email: 'zoe@famille.fr', password: 'mot-de-passe-1', pseudo: 'Zoé' }), env);
    expect(created.status).toBe(200);
    const create = calls.find((c) => c.method === 'POST');
    expect(create?.url).toBe(`${SUPABASE}/auth/v1/admin/users`);
    expect(create?.body).toEqual({ email: 'zoe@famille.fr', password: 'mot-de-passe-1', email_confirm: true, user_metadata: { display_name: 'Zoé' } });
    expect(create?.headers.apikey).toBe('sb_secret_abc');
    expect(create?.headers.Authorization).toBeUndefined();
  });

  it('adresse déjà prise : 422 « email_pris »', async () => {
    server(() => new Response(JSON.stringify({ code: 422, error_code: 'email_exists', msg: 'A user with this email address has already been registered' }), { status: 422 }));
    const res = await handle(post({ op: 'creer', email: 'alex@famille.fr', password: 'mot-de-passe-1', pseudo: 'Alex' }), env);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'email_pris' });
  });

  it('mot de passe changé ; jamais son propre compte supprimé ni celui d’un autre administrateur', async () => {
    const calls = server(() => new Response(JSON.stringify({ id: ID })));
    expect((await handle(post({ op: 'modifier', id: ID, password: 'nouveau-mdp-1' }), env)).status).toBe(200);
    expect(calls[0]).toMatchObject({ url: `${SUPABASE}/auth/v1/admin/users/${ID}`, method: 'PUT', body: { password: 'nouveau-mdp-1' } });
    expect(await (await handle(post({ op: 'supprimer', id: ADMIN_ID }), env)).json()).toEqual({ error: 'compte_soi_meme' });
    expect(await (await handle(post({ op: 'supprimer', id: OTHER_ADMIN }), env)).json()).toEqual({ error: 'compte_admin' });
    expect(await (await handle(post({ op: 'modifier', id: OTHER_ADMIN, password: 'nouveau-mdp-1' }), env)).json()).toEqual({ error: 'compte_admin' });
    expect((await handle(post({ op: 'supprimer', id: ID }), env)).status).toBe(200);
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
  });
});

describe('comptes en mode démo : mêmes règles', () => {
  it('l’administrateur crée un compte, qui sert tout de suite ; e-mail et mot de passe vérifiés', async () => {
    const backend = new DemoBackend(memoryStore());
    await backend.signIn('sam@demo.local');
    await expect(backend.adminListAccounts()).rejects.toThrow('reserve_admin');
    await expect(backend.adminCreateAccount({ email: 'zoe@demo.local', password: 'mot-de-passe-1', displayName: 'Zoé' })).rejects.toThrow('reserve_admin');
    await backend.signIn('alex@demo.local');
    await expect(backend.adminCreateAccount({ email: 'zoe', password: 'mot-de-passe-1', displayName: 'Zoé' })).rejects.toThrow('email_invalide');
    await expect(backend.adminCreateAccount({ email: 'zoe@demo.local', password: 'court', displayName: 'Zoé' })).rejects.toThrow('mdp_trop_court');
    await expect(backend.adminCreateAccount({ email: 'zoe@demo.local', password: 'mot-de-passe-1', displayName: ' ' })).rejects.toThrow('nom_invalide');
    await expect(backend.adminCreateAccount({ email: 'Sam@demo.local', password: 'mot-de-passe-1', displayName: 'Sam 2' })).rejects.toThrow('email_pris');
    await backend.adminCreateAccount({ email: ' Zoe@Demo.local ', password: 'mot-de-passe-1', displayName: ' Zoé ' });
    const zoe = (await backend.adminListAccounts()).find((a) => a.email === 'zoe@demo.local');
    expect(zoe).toBeTruthy();
    expect((await backend.listMembers()).find((m) => m.id === zoe?.id)).toMatchObject({ displayName: 'Zoé', isAdmin: false, canSort: false });
    await backend.signIn('zoe@demo.local');
    expect(await backend.currentUser()).toEqual({ id: zoe?.id, email: 'zoe@demo.local' });
  });

  it('modifier, supprimer : jamais son propre compte ; le compte supprimé emporte ses données', async () => {
    const backend = new DemoBackend(memoryStore());
    await backend.signIn('alex@demo.local');
    const accounts = await backend.adminListAccounts();
    const sam = accounts.find((a) => a.email === 'sam@demo.local')!;
    const alex = accounts.find((a) => a.email === 'alex@demo.local')!;
    await expect(backend.adminUpdateAccount(sam.id, {})).rejects.toThrow('donnees_invalides');
    await expect(backend.adminUpdateAccount(sam.id, { password: 'court' })).rejects.toThrow('mdp_trop_court');
    await expect(backend.adminUpdateAccount(sam.id, { email: 'robin@demo.local' })).rejects.toThrow('email_pris');
    await backend.adminUpdateAccount(sam.id, { email: 'samuel@demo.local', password: 'nouveau-mdp-1' });
    await expect(backend.adminDeleteAccount(alex.id)).rejects.toThrow('compte_soi_meme');
    await expect(backend.adminDeleteAccount('inconnu')).rejects.toThrow('compte_introuvable');
    await backend.signIn('samuel@demo.local');
    await backend.setTopSize({ id: 21, type: 'ANIME', title: 'One Piece', image: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/1.png' }, 1);
    await backend.claimCharacter({ id: 21, type: 'ANIME', title: 'One Piece', image: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/1.png' }, { id: 40, name: 'Luffy', image: 'https://s4.anilist.co/file/anilistcdn/character/large/1.png' }, null);
    await backend.signIn('alex@demo.local');
    await backend.adminDeleteAccount(sam.id);
    expect((await backend.listMembers()).some((m) => m.id === sam.id)).toBe(false);
    expect(await backend.claimsForCharacters([40])).toEqual([]);
    await expect(backend.signIn('samuel@demo.local')).rejects.toThrow();
  });
});
