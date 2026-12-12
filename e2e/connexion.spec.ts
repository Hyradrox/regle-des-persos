/**
 * Mode connecté (version construite avec .env.e2e-auth) : Supabase est simulé ici en interceptant
 * les appels réseau. Vérifie la connexion, l'absence de boucle de rechargement, l'appel des
 * fonctions de la base et la déconnexion.
 */
import { expect, test, type Page } from '@playwright/test';
import { mockAniList } from './anilist-mock';
import { SCHEMA_VERSION } from '../src/domain/rules';
import { expectAccessible } from './helpers';

const API = 'http://127.0.0.1:54321';
const USER_ID = '5e5e5e5e-0000-4000-8000-000000000001';
const EMAIL = 'lea@example.org';
const PASSWORD = 'une-phrase-de-passe-solide';

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

function session() {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: USER_ID, email: EMAIL, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 })}.signature-factice`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'jeton-factice',
    user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: { provider: 'email' }, user_metadata: {}, identities: [], created_at: new Date().toISOString() },
  };
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

interface Calls {
  count: Record<string, number>;
  rpc: { name: string; body: Record<string, unknown> }[];
}

interface Extra {
  /** Ligne de la table settings (null : table absente, ancienne base). */
  settings?: Record<string, unknown> | null;
  /** Réponse du relais des jeux vidéo (fonction « jeux »). */
  jeux?: { status: number; body: unknown };
}

/** `schema` : version renvoyée par schema_version() ; null = fonction absente (base pas à jour). */
async function mockSupabase(page: Page, profile: Record<string, unknown> = {}, schema: number | null = SCHEMA_VERSION, extra: Extra = {}): Promise<Calls> {
  const calls: Calls = { count: {}, rpc: [] };
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const key = `${req.method()} ${url.pathname}`;
    calls.count[key] = (calls.count[key] ?? 0) + 1;
    const json = (status: number, body: unknown) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });

    if (url.pathname === '/auth/v1/token') {
      const body = req.postDataJSON() as { email: string; password: string };
      return body.email === EMAIL && body.password === PASSWORD ? json(200, session()) : json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS });
    if (url.pathname === '/auth/v1/user') return json(200, session().user);
    if (url.pathname === '/rest/v1/rpc/schema_version') {
      return schema === null ? json(404, { code: 'PGRST202', message: 'Could not find the function public.schema_version without parameters in the schema cache' }) : json(200, schema);
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      calls.rpc.push({ name: url.pathname.slice('/rest/v1/rpc/'.length), body: req.postDataJSON() as Record<string, unknown> });
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (url.pathname === '/rest/v1/profiles') return json(200, [{ id: USER_ID, display_name: 'lea', avatar_url: null, ...profile }]);
    if (url.pathname === '/rest/v1/settings') {
      return extra.settings === null ? json(404, { code: '42P01', message: 'relation "public.settings" does not exist' }) : json(200, [extra.settings ?? { games_source: 'wikidata' }]);
    }
    if (url.pathname === '/functions/v1/jeux' && extra.jeux) return json(extra.jeux.status, extra.jeux.body);
    if (url.pathname.startsWith('/rest/v1/')) return json(200, []);
    return json(404, { message: 'non simulé' });
  });
  return calls;
}

async function login(page: Page, password = PASSWORD) {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  await page.getByLabel('Adresse e-mail').fill(EMAIL);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('page de connexion sans mode démo ; mauvais mot de passe refusé', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  await expect(page.getByText('Mode démo')).toHaveCount(0);
  await expectAccessible(page);
  await login(page, 'mauvais-mot-de-passe');
  await expect(page.getByRole('alert')).toHaveText('Adresse e-mail ou mot de passe incorrect.');
});

test('connexion : l’accueil s’affiche, sans boucle de rechargement', async ({ page }) => {
  const calls = await mockSupabase(page);
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await expect(page.getByText('Mode démo')).toHaveCount(0);
  // Régression : l'application ne doit pas recharger la session en boucle.
  await page.waitForTimeout(3000);
  expect(calls.count['GET /rest/v1/profiles'] ?? 0).toBeLessThanOrEqual(4);
  await expectAccessible(page);
});

test('choisir un top et un personnage appelle les fonctions de la base, puis déconnexion', async ({ page }) => {
  const calls = await mockSupabase(page);
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await page.goto('./#/anime/813');
  await expect(page.locator('main h1')).toHaveText('Dragon Ball Z');
  await page.locator('label[for="top-3"]').click();
  await expect.poll(() => calls.rpc.find((c) => c.name === 'set_top_size')?.body).toMatchObject({ p_anime_id: 813, p_anime_title: 'Dragon Ball Z', p_size: 3 });

  await page.goto('./#/profil');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  expect(calls.count['POST /auth/v1/logout']).toBe(1);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
});

test('droit de choisir l’ordre des anime : lu dans la base (can_sort), affiché dans le profil', async ({ page }) => {
  await mockSupabase(page, { can_sort: true });
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await page.goto('./#/profil');
  await expect(page.getByTestId('droit-tri')).toContainText('vous pouvez le choisir');
  await page.goto('./#/explorer');
  await expect(page.getByLabel('Classement')).toBeVisible();
});

test('sans le droit : les plus populaires d’abord, et le profil le dit', async ({ page }) => {
  await mockSupabase(page, { can_sort: false });
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await page.goto('./#/profil');
  await expect(page.getByTestId('droit-tri')).toContainText('les plus populaires d’abord');
  await page.goto('./#/explorer');
  await expect(page.locator('.media-card').first()).toBeVisible();
  await expect(page.getByLabel('Classement')).toHaveCount(0);
});

test('base pas à jour (schema.sql pas relancé) : un bandeau le dit, avec quoi faire', async ({ page }) => {
  await mockSupabase(page, {}, null);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await expect(page.getByText('Base de données pas à jour')).toBeVisible();
  await expect(page.locator('main')).toContainText('supabase/schema.sql');
});

test('base d’une version précédente : le bandeau le dit aussi', async ({ page }) => {
  await mockSupabase(page, {}, 2);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await expect(page.getByText('Base de données pas à jour')).toBeVisible();
});

test('administrateur : droit de trier, source des jeux avec test IGDB, sauvegarde', async ({ page }) => {
  const calls = await mockSupabase(page, { is_admin: true, can_sort: false }, SCHEMA_VERSION, { jeux: { status: 503, body: { error: 'igdb_non_configure' } } });
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await page.goto('./#/profil');
  await page.getByRole('link', { name: 'Ouvrir l’administration' }).click();
  await expect(page.locator('main h1')).toHaveText('Administration');
  await expect(page.getByText('Aucun duel en cours.')).toBeVisible();
  await expectAccessible(page);

  // Case contrôlée par la base (simulée, qui ne change pas) : on clique au lieu de cocher.
  await page.getByLabel(/^lea \(vous\)/).click();
  await expect.poll(() => calls.rpc.find((c) => c.name === 'admin_set_can_sort')?.body).toEqual({ p_user: USER_ID, p_value: true });

  // Test du relais : les secrets manquent → message qui dit quoi faire.
  await page.getByRole('button', { name: 'Tester IGDB' }).click();
  await expect(page.getByTestId('diagnostic-igdb')).toContainText('IGDB_CLIENT_ID');
  // Passer à IGDB sans test réussi : confirmation demandée.
  await page.getByLabel('IGDB (Twitch)').click();
  await page.getByRole('button', { name: 'Passer à IGDB' }).click();
  await expect.poll(() => calls.rpc.find((c) => c.name === 'set_games_source')?.body).toEqual({ p_source: 'igdb' });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^regle-des-persos-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
  const { readFile } = await import('node:fs/promises');
  const backup = JSON.parse(await readFile(await file.path(), 'utf8')) as { application: string; schemaVersion: number; tables: Record<string, unknown[]> };
  expect(backup.application).toBe('regle-des-persos');
  expect(backup.schemaVersion).toBe(SCHEMA_VERSION);
  expect(backup.tables.profiles).toHaveLength(1);
});

test('sans être administrateur : pas de lien, et la page le refuse', async ({ page }) => {
  await mockSupabase(page, { is_admin: false });
  await mockAniList(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  await page.goto('./#/profil');
  await expect(page.getByRole('link', { name: 'Ouvrir l’administration' })).toHaveCount(0);
  await page.goto('./#/admin');
  await expect(page.getByText('Réservé à l’administrateur de la famille.')).toBeVisible();
});

test('base à jour : pas de bandeau', async ({ page }) => {
  await mockSupabase(page);
  await login(page);
  await expect(page.locator('main h1')).toHaveText('Bonjour lea');
  await expect(page.getByText('Base de données pas à jour')).toHaveCount(0);
});
