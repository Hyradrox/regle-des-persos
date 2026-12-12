/**
 * Relais IGDB de « Règle des persos » (Supabase Edge Function « jeux »).
 *
 * IGDB (la base de jeux vidéo de Twitch) demande une clé et refuse les appels directs d'un
 * navigateur. Cette fonction garde la clé (secrets IGDB_CLIENT_ID et IGDB_CLIENT_SECRET, jamais dans
 * le site) et ne fait que quelques demandes prévues à l'avance : pas de requête libre. Supabase la
 * réserve aux membres connectés (jeton vérifié avant l'appel).
 *
 * Mise en place : docs/HEBERGEMENT.md, étape « Jeux vidéo ». Fichier autonome : il se colle tel quel
 * dans l'éditeur de fonctions de Supabase. Les fonctions exportées sont testées dans tests/jeux.test.ts.
 */

/** Demandes acceptées. */
export type JeuxRequest =
  | { op: 'populaires'; page: number; tri?: 'populaires' | 'notes' }
  | { op: 'recherche'; q: string }
  | { op: 'jeu'; id: number }
  | { op: 'persos'; jeu: number; page: number }
  | { op: 'avec_persos'; ids: number[] };

export const PAGE_SIZE = 50;
/** Champs d'un jeu pour les listes. */
export const GAME_FIELDS = 'name,cover.image_id,first_release_date,genres.name,total_rating,total_rating_count';
/** Jeux principaux, remakes, remasters, versions étendues (pas les DLC, éditions, packs…). */
const MAIN_GAMES = 'game_type = (0,8,9,10) & version_parent = null';

const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Texte de recherche sans guillemets ni caractères de contrôle (il est placé entre guillemets). */
export function cleanSearch(q: unknown): string | null {
  if (typeof q !== 'string') return null;
  const s = q
    .replace(/["\\\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return s.length >= 2 ? s : null;
}

/** Demande du site → requête IGDB (Apicalypse), ou null si la demande n'est pas prévue. */
export function buildRequest(input: unknown): { endpoint: string; body: string } | null {
  if (!input || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  switch (r.op) {
    case 'populaires': {
      const page = int(r.page, 1, 200);
      if (page === null) return null;
      const notes = r.tri === 'notes';
      return {
        endpoint: 'games',
        body: `fields ${GAME_FIELDS}; where ${MAIN_GAMES} & total_rating_count > ${notes ? 150 : 10}; sort ${notes ? 'total_rating' : 'total_rating_count'} desc; limit ${PAGE_SIZE}; offset ${(page - 1) * PAGE_SIZE};`,
      };
    }
    case 'recherche': {
      const q = cleanSearch(r.q);
      if (!q) return null;
      return { endpoint: 'games', body: `search "${q}"; fields ${GAME_FIELDS}; where game_type = (0,8,9,10,11) & version_parent = null; limit 30;` };
    }
    case 'jeu': {
      const id = int(r.id, 1, 100_000_000);
      if (id === null) return null;
      return {
        endpoint: 'games',
        body: `fields ${GAME_FIELDS},summary,artworks.image_id,screenshots.image_id,platforms.name,involved_companies.company.name,involved_companies.developer,franchises.name; where id = ${id}; limit 1;`,
      };
    }
    case 'persos': {
      const jeu = int(r.jeu, 1, 100_000_000);
      const page = int(r.page, 1, 20);
      if (jeu === null || page === null) return null;
      return { endpoint: 'characters', body: `fields name,mug_shot.image_id; where games = (${jeu}); sort id asc; limit ${PAGE_SIZE}; offset ${(page - 1) * PAGE_SIZE};` };
    }
    case 'avec_persos': {
      const ids = Array.isArray(r.ids) ? r.ids.map((v) => int(v, 1, 100_000_000)) : [];
      if (!ids.length || ids.length > PAGE_SIZE || ids.some((v) => v === null)) return null;
      return { endpoint: 'characters', body: `fields games; where games = (${ids.join(',')}); limit 500;` };
    }
    default:
      return null;
  }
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

/** Jeton Twitch (valable environ deux mois), gardé en mémoire entre deux appels. */
let token: { value: string; until: number } | null = null;

async function accessToken(clientId: string, secret: string): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(secret)}&grant_type=client_credentials`;
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) throw new Error(`twitch ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, until: Date.now() + body.expires_in * 1000 };
  return token.value;
}

async function igdb(clientId: string, secret: string, endpoint: string, body: string, retried = false): Promise<unknown> {
  const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: { 'Client-ID': clientId, Authorization: `Bearer ${await accessToken(clientId, secret)}`, Accept: 'application/json' },
    body,
  });
  if (res.status === 401 && !retried) {
    token = null; // jeton expiré ou révoqué : on en redemande un
    return igdb(clientId, secret, endpoint, body, true);
  }
  if (!res.ok) throw new Error(`igdb ${res.status}`);
  return res.json();
}

export async function handle(req: Request, env: (key: string) => string | undefined): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'methode' }, 405);
  const clientId = env('IGDB_CLIENT_ID');
  const secret = env('IGDB_CLIENT_SECRET');
  if (!clientId || !secret) return json({ error: 'igdb_non_configure' }, 503);
  let input: unknown;
  try {
    input = await req.json();
  } catch {
    return json({ error: 'requete_invalide' }, 400);
  }
  const built = buildRequest(input);
  if (!built) return json({ error: 'requete_invalide' }, 400);
  try {
    return json(await igdb(clientId, secret, built.endpoint, built.body));
  } catch (e) {
    console.error(e);
    return json({ error: 'igdb_indisponible' }, 502);
  }
}

if (deno) deno.serve((req) => handle(req, (k) => deno.env.get(k)));
