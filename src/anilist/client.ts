/**
 * Client de l'API publique d'AniList (GraphQL, gratuite, sans clé, usage non commercial).
 *
 * L'API limite le nombre de requêtes (90 par minute en temps normal, 30 en mode dégradé) et ce
 * quota est partagé par tous les appareils d'une même connexion Internet. D'où :
 * - un cache (mémoire + navigateur) avec durée de validité ;
 * - une seule requête à la fois, en respectant les en-têtes X-RateLimit-* ;
 * - en cas de dépassement (429), une attente courte puis un message clair.
 */
import type { CharacterNode, MediaDetail, MediaRef, MediaType, Page } from '../types';
import { toCharacter, toMediaDetail, toMediaRef, type RawCharacterEdge, type RawMedia } from './map';

export const ANILIST_URL = 'https://graphql.anilist.co';
const CACHE_PREFIX = 'regle-des-persos:cache:v1:';
const CACHE_MAX_ENTRIES = 150;
const HOUR = 3600_000;

export class RateLimitError extends Error {
  readonly retryAfter: number;
  constructor(retryAfter: number) {
    super(`Trop de recherches d’un coup : réessayez dans ${retryAfter} s.`);
    this.name = 'RateLimitError';
    this.retryAfter = retryAfter;
  }
}

export class AniListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AniListError';
  }
}

const MEDIA_CARD = `fragment card on Media { id type title { romaji english native } coverImage { large medium } format startDate { year } genres averageScore }`;

const SEARCH_QUERY = `query ($page: Int, $type: MediaType, $search: String, $genre: String, $sort: [MediaSort]) {
  Page(page: $page, perPage: 24) {
    pageInfo { hasNextPage currentPage }
    media(type: $type, search: $search, genre: $genre, sort: $sort, isAdult: false) { ...card }
  }
}
${MEDIA_CARD}`;

const DETAIL_QUERY = `query ($id: Int) {
  Media(id: $id, isAdult: false) { ...card bannerImage description(asHtml: false) episodes chapters status }
}
${MEDIA_CARD}`;

const CHARACTERS_QUERY = `query ($id: Int, $page: Int) {
  Media(id: $id, isAdult: false) {
    characters(page: $page, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) {
      pageInfo { hasNextPage currentPage }
      edges { role node { id name { full native } image { large medium } } }
    }
  }
}`;

const DEFILE_QUERY = `query ($page: Int, $sort: [MediaSort], $genre: String) {
  Page(page: $page, perPage: 10) {
    pageInfo { hasNextPage currentPage }
    media(type: ANIME, sort: $sort, genre: $genre, isAdult: false, format_in: [TV, TV_SHORT, MOVIE, ONA, OVA]) {
      ...card
      relations { edges { relationType(version: 2) node { type format } } }
      characters(perPage: 12, sort: [ROLE, FAVOURITES_DESC]) { edges { role node { id name { full native } image { large medium } } } }
    }
  }
}
${MEDIA_CARD}`;

// ---------- cache ----------

const memory = new Map<string, { t: number; v: unknown }>();

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readCache<T>(key: string, ttl: number): T | undefined {
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && now - hit.t < ttl) return hit.v as T;
  const ls = storage();
  if (!ls) return undefined;
  try {
    const raw = ls.getItem(CACHE_PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as { t: number; v: T };
    if (now - entry.t >= ttl) return undefined;
    memory.set(key, entry);
    return entry.v;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, v: unknown): void {
  const entry = { t: Date.now(), v };
  memory.set(key, entry);
  const ls = storage();
  if (!ls) return;
  try {
    const keys = Object.keys(ls).filter((k) => k.startsWith(CACHE_PREFIX));
    if (keys.length >= CACHE_MAX_ENTRIES) {
      const oldest = keys
        .map((k) => ({ k, t: Number((JSON.parse(ls.getItem(k) ?? '{}') as { t?: number }).t ?? 0) }))
        .sort((a, b) => a.t - b.t)
        .slice(0, keys.length - CACHE_MAX_ENTRIES + 20);
      for (const o of oldest) ls.removeItem(o.k);
    }
    ls.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    /* stockage plein ou indisponible : le cache mémoire suffit */
  }
}

export function clearAniListCache(): void {
  memory.clear();
  const ls = storage();
  if (!ls) return;
  try {
    for (const k of Object.keys(ls)) if (k.startsWith(CACHE_PREFIX)) ls.removeItem(k);
  } catch {
    /* rien */
  }
}

// ---------- file d'attente et limite de débit ----------

let chain: Promise<unknown> = Promise.resolve();
let remaining = Infinity;
let resetAt = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(query: string, variables: Record<string, unknown>, retried = false): Promise<unknown> {
  if (remaining <= 1 && resetAt > Date.now()) {
    const wait = resetAt - Date.now();
    if (wait > 10_000) throw new RateLimitError(Math.ceil(wait / 1000));
    await sleep(wait);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
  } catch {
    throw new AniListError('AniList ne répond pas : vérifiez votre connexion Internet.');
  } finally {
    clearTimeout(timer);
  }
  const rem = Number(res.headers.get('X-RateLimit-Remaining'));
  if (Number.isFinite(rem) && res.headers.has('X-RateLimit-Remaining')) remaining = rem;
  const reset = Number(res.headers.get('X-RateLimit-Reset'));
  if (Number.isFinite(reset) && reset > 0) resetAt = reset * 1000;
  if (res.status === 429) {
    const retry = Math.max(1, Number(res.headers.get('Retry-After')) || 60);
    remaining = 0;
    resetAt = Date.now() + retry * 1000;
    if (!retried && retry <= 8) {
      await sleep(retry * 1000);
      return send(query, variables, true);
    }
    throw new RateLimitError(retry);
  }
  let body: { data?: unknown; errors?: { message: string; status?: number }[] };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new AniListError('Réponse illisible d’AniList. Réessayez plus tard.');
  }
  if (!res.ok || body.errors?.length) {
    if (body.errors?.some((e) => e.status === 404)) return null;
    throw new AniListError('AniList a refusé la demande. Réessayez plus tard.');
  }
  return body.data;
}

/** Une requête GraphQL, avec cache et file d'attente. */
export function gql<T>(name: string, query: string, variables: Record<string, unknown>, ttl: number): Promise<T> {
  const key = `${name}:${JSON.stringify(variables)}`;
  const cached = readCache<T>(key, ttl);
  if (cached !== undefined) return Promise.resolve(cached);
  const run = chain.then(() => {
    const again = readCache<T>(key, ttl); // une requête identique a pu aboutir pendant l'attente
    if (again !== undefined) return again;
    return send(query, variables).then((data) => {
      writeCache(key, data);
      return data as T;
    });
  });
  chain = run.catch(() => undefined);
  return run;
}

// ---------- requêtes de l'application ----------

export type MediaSort = 'TRENDING_DESC' | 'POPULARITY_DESC' | 'SEARCH_MATCH' | 'SCORE_DESC';

export interface MediaCardInfo extends MediaRef {
  format: string | null;
  year: number | null;
  genres: string[];
  score: number | null;
}

interface SearchData {
  Page: { pageInfo: { hasNextPage: boolean; currentPage: number }; media: RawMedia[] };
}

export async function searchMedia(p: { type: MediaType; search?: string; genre?: string; sort?: MediaSort; page?: number }): Promise<Page<MediaCardInfo>> {
  const search = p.search?.trim() || undefined;
  const variables = {
    page: p.page ?? 1,
    type: p.type,
    search,
    genre: p.genre || undefined,
    sort: [search ? 'SEARCH_MATCH' : (p.sort ?? 'TRENDING_DESC')],
  };
  const data = await gql<SearchData>('search', SEARCH_QUERY, variables, search ? 24 * HOUR : 6 * HOUR);
  return {
    page: data.Page.pageInfo.currentPage,
    hasNext: data.Page.pageInfo.hasNextPage,
    items: data.Page.media.map((m) => ({
      ...toMediaRef(m),
      format: m.format ?? null,
      year: m.startDate?.year ?? null,
      genres: (m.genres ?? []).filter((g) => g !== 'Hentai'),
      score: m.averageScore ?? null,
    })),
  };
}

export async function getMedia(id: number): Promise<MediaDetail | null> {
  const data = await gql<{ Media: RawMedia | null } | null>('media', DETAIL_QUERY, { id }, 7 * 24 * HOUR);
  return data?.Media ? toMediaDetail(data.Media) : null;
}

interface CharactersData {
  Media: { characters: { pageInfo: { hasNextPage: boolean; currentPage: number }; edges: RawCharacterEdge[] } } | null;
}

export async function getCharacters(animeId: number, page = 1): Promise<Page<CharacterNode>> {
  const data = await gql<CharactersData | null>('characters', CHARACTERS_QUERY, { id: animeId, page }, 7 * 24 * HOUR);
  const c = data?.Media?.characters;
  if (!c) return { items: [], hasNext: false, page };
  return { items: c.edges.map(toCharacter), hasNext: c.pageInfo.hasNextPage, page: c.pageInfo.currentPage };
}

export interface DefileAnime extends MediaCardInfo {
  characters: CharacterNode[];
  /** Saison 2, 3… : suite d'une série TV (souvent les mêmes personnages). */
  isSequel: boolean;
}

interface DefileData {
  Page: {
    pageInfo: { hasNextPage: boolean; currentPage: number };
    media: (RawMedia & { relations?: { edges: { relationType: string; node: { type: string; format: string | null } }[] }; characters?: { edges: RawCharacterEdge[] } })[];
  };
}

/** Une suite TV a pour « préquelle » un autre anime au format série TV. */
export function isTvSequel(edges: { relationType: string; node: { type: string; format: string | null } }[] | undefined): boolean {
  return (edges ?? []).some((e) => e.relationType === 'PREQUEL' && e.node.type === 'ANIME' && (e.node.format === 'TV' || e.node.format === 'TV_SHORT'));
}

/** Page du défilé : 10 anime avec leurs 12 personnages principaux, en une seule requête. */
export async function defilePage(p: { page: number; sort: MediaSort; genre?: string }): Promise<Page<DefileAnime>> {
  const data = await gql<DefileData>('defile', DEFILE_QUERY, { page: p.page, sort: [p.sort], genre: p.genre || undefined }, 6 * HOUR);
  return {
    page: data.Page.pageInfo.currentPage,
    hasNext: data.Page.pageInfo.hasNextPage,
    items: data.Page.media.map((m) => ({
      ...toMediaRef(m),
      format: m.format ?? null,
      year: m.startDate?.year ?? null,
      genres: (m.genres ?? []).filter((g) => g !== 'Hentai'),
      score: m.averageScore ?? null,
      characters: (m.characters?.edges ?? []).map(toCharacter),
      isSequel: isTvSequel(m.relations?.edges),
    })),
  };
}

/** Pour les tests : remet le compteur de débit à zéro. */
export function resetRateLimitForTests(): void {
  remaining = Infinity;
  resetAt = 0;
  chain = Promise.resolve();
}
