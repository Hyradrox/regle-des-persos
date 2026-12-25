/**
 * Comptes de la famille (Supabase Edge Function « comptes »), pour la page Administration.
 *
 * Créer un compte, changer son adresse e-mail ou son mot de passe, le supprimer : le service de
 * connexion de Supabase ne le permet qu'avec la clé secrète du projet. Cette clé ne quitte jamais
 * Supabase : la fonction la lit dans ses variables (SUPABASE_SECRET_KEYS, ou l'ancienne
 * SUPABASE_SERVICE_ROLE_KEY), fournies d'office par Supabase : rien à copier. En secours seulement,
 * un secret COMPTES_SECRET_KEY rangé à la main dans les secrets des fonctions (guide, étape 8).
 *
 * Réservée à l'administrateur : elle demande à la base (fonction admin_check, avec le jeton de
 * l'appel) si la personne qui appelle est administrateur. Ainsi la règle reste dans la base
 * (require_admin), comme pour les autres actions d'administration. L'option « Verify JWT » de la
 * fonction peut rester désactivée.
 *
 * Mise en place : docs/HEBERGEMENT.md, étape « Comptes ». Fichier autonome : il se colle tel quel
 * dans l'éditeur de fonctions de Supabase. Les fonctions exportées sont testées dans tests/comptes.test.ts.
 */

/** Longueur minimale d'un mot de passe (comme MIN_PASSWORD dans src/domain/rules.ts). */
export const MIN_PASSWORD = 10;
const MAX_PASSWORD = 72;

/** Demandes acceptées. */
export type ComptesRequest =
  | { op: 'liste' }
  | { op: 'creer'; email: string; password: string; pseudo: string }
  | { op: 'modifier'; id: string; email?: string; password?: string }
  | { op: 'supprimer'; id: string };

/** Un compte, tel que la page Administration le reçoit. */
export interface Compte {
  id: string;
  email: string;
  createdAt: string | null;
  lastSignInAt: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function cleanEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

/** Demande du site → demande vérifiée, ou un code d'erreur. */
export function parseRequest(input: unknown): ComptesRequest | { error: string } {
  if (!input || typeof input !== 'object') return { error: 'requete_invalide' };
  const r = input as Record<string, unknown>;
  const password = (v: unknown) => (typeof v === 'string' && v.length >= MIN_PASSWORD && v.length <= MAX_PASSWORD ? v : null);
  const id = typeof r.id === 'string' && UUID.test(r.id) ? r.id : null;
  switch (r.op) {
    case 'liste':
      return { op: 'liste' };
    case 'creer': {
      const email = cleanEmail(r.email);
      const pseudo = typeof r.pseudo === 'string' ? r.pseudo.trim() : '';
      if (!email) return { error: 'email_invalide' };
      if (!password(r.password)) return { error: 'mdp_trop_court' };
      if (pseudo.length < 1 || pseudo.length > 30) return { error: 'nom_invalide' };
      return { op: 'creer', email, password: r.password as string, pseudo };
    }
    case 'modifier': {
      if (!id) return { error: 'requete_invalide' };
      const out: Extract<ComptesRequest, { op: 'modifier' }> = { op: 'modifier', id };
      if (r.email !== undefined) {
        const email = cleanEmail(r.email);
        if (!email) return { error: 'email_invalide' };
        out.email = email;
      }
      if (r.password !== undefined) {
        if (!password(r.password)) return { error: 'mdp_trop_court' };
        out.password = r.password as string;
      }
      if (!out.email && !out.password) return { error: 'requete_invalide' };
      return out;
    }
    case 'supprimer':
      return id ? { op: 'supprimer', id } : { error: 'requete_invalide' };
    default:
      return { error: 'requete_invalide' };
  }
}

/**
 * Clé secrète du projet : la nouvelle (SUPABASE_SECRET_KEYS, un objet JSON, clé « default »), sinon
 * l'ancienne clé service_role, sinon celle rangée à la main (COMPTES_SECRET_KEY). Null si aucune.
 */
export function secretKey(env: (key: string) => string | undefined): string | null {
  const keys = env('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      const k = parsed.default ?? Object.values(parsed)[0];
      if (typeof k === 'string' && k) return k;
    } catch {
      /* mal formée : on essaie l'ancienne clé */
    }
  }
  return env('SUPABASE_SERVICE_ROLE_KEY')?.trim() || env('COMPTES_SECRET_KEY')?.trim() || null;
}

/** En-têtes des appels au service de connexion : une nouvelle clé (sb_secret_…) n'est pas un jeton. */
export function adminHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_') ? { apikey: key, 'Content-Type': 'application/json' } : { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

/** Réponse d'erreur du service de connexion → code du site. */
export function authError(status: number, body: unknown): string {
  const b = (body ?? {}) as { error_code?: unknown; code?: unknown; msg?: unknown; message?: unknown };
  const code = String(b.error_code ?? b.code ?? '');
  const msg = String(b.msg ?? b.message ?? '').toLowerCase();
  if (code === 'email_exists' || code === 'user_already_exists' || msg.includes('already been registered')) return 'email_pris';
  if (code === 'weak_password' || msg.includes('password')) return 'mdp_faible';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'email_invalide';
  if (status === 404 || code === 'user_not_found') return 'compte_introuvable';
  return 'comptes_indisponible';
}

export function toCompte(u: Record<string, unknown>): Compte {
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return { id: String(u.id), email: s(u.email) ?? '', createdAt: s(u.created_at), lastSignInAt: s(u.last_sign_in_at) };
}

// ---------- serveur (Deno, sur Supabase) ----------

interface DenoLike {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response>): void;
}
const deno = (globalThis as unknown as { Deno?: DenoLike }).Deno;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/**
 * Identifiant de l'administrateur qui appelle, demandé à la base (admin_check, avec le jeton de
 * l'appel) ; sinon le code d'erreur (non_connecte, reserve_admin).
 */
export async function callerAdmin(req: Request, env: (key: string) => string | undefined): Promise<{ id: string } | { error: string }> {
  const auth = req.headers.get('authorization') ?? '';
  const base = env('SUPABASE_URL');
  // Un jeton de session (trois parties) ; la clé publique seule ne suffit pas.
  if (!base || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return { error: 'non_connecte' };
  const apikey = req.headers.get('apikey') ?? env('SUPABASE_ANON_KEY') ?? '';
  try {
    const res = await fetch(`${base}/rest/v1/rpc/admin_check`, { method: 'POST', headers: { Authorization: auth, apikey, 'Content-Type': 'application/json' }, body: '{}' });
    const body = (await res.json().catch(() => null)) as unknown;
    if (res.ok && typeof body === 'string' && UUID.test(body)) return { id: body };
    const msg = String((body as { message?: unknown } | null)?.message ?? '');
    if (msg === 'reserve_admin') return { error: 'reserve_admin' };
    // Fonction absente : la base n'a pas reçu la dernière version de schema.sql.
    if (res.status === 404) return { error: 'base_a_mettre_a_jour' };
    return { error: 'non_connecte' };
  } catch {
    return { error: 'comptes_indisponible' };
  }
}

/** Vrai si ce compte est administrateur (lu avec le jeton de l'appel : la famille voit les profils). */
async function isAdminAccount(req: Request, env: (key: string) => string | undefined, id: string): Promise<boolean> {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/profiles?select=is_admin&id=eq.${id}`, {
    headers: { Authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? env('SUPABASE_ANON_KEY') ?? '' },
  });
  const rows = res.ok ? ((await res.json()) as { is_admin?: boolean }[]) : [];
  return rows.some((r) => r.is_admin === true);
}

async function gotrue(env: (key: string) => string | undefined, key: string, path: string, method: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/admin/${path}`, { method, headers: adminHeaders(key), body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export async function handle(req: Request, env: (key: string) => string | undefined): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'methode' }, 405);
  const admin = await callerAdmin(req, env);
  if ('error' in admin) return json({ error: admin.error }, admin.error === 'reserve_admin' ? 403 : admin.error === 'non_connecte' ? 401 : admin.error === 'base_a_mettre_a_jour' ? 409 : 502);
  const key = secretKey(env);
  if (!key) return json({ error: 'comptes_cle' }, 503);
  let input: unknown;
  try {
    input = await req.json();
  } catch {
    return json({ error: 'requete_invalide' }, 400);
  }
  const r = parseRequest(input);
  if ('error' in r) return json({ error: r.error }, 400);
  try {
    if (r.op === 'liste') {
      const comptes: Compte[] = [];
      for (let page = 1; page <= 10; page += 1) {
        const res = await gotrue(env, key, `users?page=${page}&per_page=100`, 'GET');
        if (res.status === 401 || res.status === 403) return json({ error: 'comptes_cle' }, 503);
        if (res.status >= 300) return json({ error: authError(res.status, res.body) }, 502);
        const users = ((res.body as { users?: Record<string, unknown>[] } | null)?.users ?? []).map(toCompte);
        comptes.push(...users);
        if (users.length < 100) break;
      }
      return json({ comptes });
    }
    if (r.op === 'creer') {
      // Adresse confirmée d'office : le membre se connecte tout de suite avec ce mot de passe.
      // Le pseudo passe par les métadonnées : la base en fait celui du profil (handle_new_user).
      const res = await gotrue(env, key, 'users', 'POST', { email: r.email, password: r.password, email_confirm: true, user_metadata: { display_name: r.pseudo } });
      if (res.status === 401 || res.status === 403) return json({ error: 'comptes_cle' }, 503);
      if (res.status >= 300) return json({ error: authError(res.status, res.body) }, 422);
      return json({ compte: toCompte((res.body ?? {}) as Record<string, unknown>) });
    }
    // Modifier ou supprimer : jamais le compte d'un autre administrateur ; pas le sien pour la suppression.
    if (r.op === 'supprimer' && r.id === admin.id) return json({ error: 'compte_soi_meme' }, 422);
    if (r.id !== admin.id && (await isAdminAccount(req, env, r.id))) return json({ error: 'compte_admin' }, 422);
    const res =
      r.op === 'modifier'
        ? await gotrue(env, key, `users/${r.id}`, 'PUT', { ...(r.email ? { email: r.email, email_confirm: true } : {}), ...(r.password ? { password: r.password } : {}) })
        : await gotrue(env, key, `users/${r.id}`, 'DELETE');
    if (res.status === 401 || res.status === 403) return json({ error: 'comptes_cle' }, 503);
    if (res.status >= 300) return json({ error: authError(res.status, res.body) }, 422);
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: 'comptes_indisponible' }, 502);
  }
}

if (deno) deno.serve((req) => handle(req, (k) => deno.env.get(k)));
