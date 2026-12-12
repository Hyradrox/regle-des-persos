/**
 * Appels aux wikis (Wikidata, Wikipédia, Commons, wikis de fans Fandom) depuis le navigateur :
 * API MediaWiki anonymes (`origin=*`), avec cache (mémoire + navigateur, une semaine) et nouvel
 * essai quand le service fait patienter.
 */
import { pause } from '../anilist/client';

const PREFIX = 'regle-des-persos:wd-jeux:v1:';
export const WEEK = 7 * 24 * 3600_000;
/** Au-delà, un appel est abandonné (jamais de chargement sans fin). */
const TIMEOUT = 10_000;

/** Nom du service, pour le bandeau « … fait patienter ». */
const sourceName = (url: string) => (url.includes('fandom') ? 'Fandom' : url.includes('wikipedia') ? 'Wikipédia' : url.includes('commons') ? 'Wikimedia Commons' : 'Wikidata');

const memory = new Map<string, { t: number; v: unknown }>();

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export class WikidataError extends Error {
  /** Vrai quand l'adresse semble ne pas exister (refus réseau en ligne, 404) : pas une simple lenteur. */
  readonly missing: boolean;
  constructor(missing = false) {
    super('Wikidata ne répond pas pour l’instant. Réessayez dans un moment.');
    this.name = 'AniListError'; // affiché tel quel par ErrorBox
    this.missing = missing;
  }
}

/** Le navigateur se dit connecté (sinon, un échec ne prouve pas qu'un site n'existe pas). */
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** GET avec cache (mémoire + navigateur). `origin=*` : appel anonyme permis par Wikimedia. */
export async function cachedGet<T>(url: string, params: Record<string, string>, ttl = WEEK): Promise<T> {
  const query = new URLSearchParams({ ...params, format: 'json', origin: '*' }).toString();
  const key = `${url}?${query}`;
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && now - hit.t < ttl) return hit.v as T;
  try {
    const raw = store()?.getItem(PREFIX + key);
    if (raw) {
      const entry = JSON.parse(raw) as { t: number; v: T };
      if (now - entry.t < ttl) {
        memory.set(key, entry);
        return entry.v;
      }
    }
  } catch {
    /* cache illisible */
  }
  let body: (T & { error?: unknown }) | null = null;
  for (let attempt = 0; attempt < 3 && !body; attempt += 1) {
    let res: Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    try {
      res = await fetch(key, { signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      // Un sous-domaine Fandom inexistant répond 404 sans autorisation CORS : le navigateur ne
      // montre qu'un refus réseau. Un délai dépassé (AbortError) n'est, lui, qu'une lenteur.
      throw new WikidataError(!controller.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError') && online());
    }
    // Trop de demandes : Wikimedia dit combien de temps attendre ; on patiente et on réessaie.
    if ((res.status === 429 || res.status === 503) && attempt < 2) {
      clearTimeout(timer);
      const wait = Math.min(20, Math.max(2, Number(res.headers.get('Retry-After')) || 5 * (attempt + 1)));
      await pause(wait * 1000, sourceName(url));
      continue;
    }
    if (!res.ok) {
      clearTimeout(timer);
      throw new WikidataError(res.status === 404 || res.status === 410);
    }
    body = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
    clearTimeout(timer);
    if (!body || body.error) {
      // Recherche momentanément surchargée (« cirrussearch-too-busy-error ») : on patiente et on réessaie.
      const code = String((body?.error as { code?: unknown } | undefined)?.code ?? '');
      if (/busy|maxlag|ratelimit/.test(code) && attempt < 2) {
        body = null;
        await pause(3000 * (attempt + 1), sourceName(url));
        continue;
      }
      throw new WikidataError();
    }
  }
  if (!body) throw new WikidataError();
  const entry = { t: now, v: body };
  memory.set(key, entry);
  try {
    store()?.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    /* stockage plein : le cache mémoire suffit */
  }
  return body;
}
