/**
 * Français pour les œuvres : AniList ne fournit que l'anglais et le japonais. On complète avec :
 * - Wikidata (titre français), retrouvé grâce aux identifiants AniList (propriétés P8729 pour les
 *   anime, P8731 pour les manga) ;
 * - Wikipédia en français (présentation de l'œuvre, licence CC BY-SA), via l'article de l'œuvre
 *   ou, à défaut, celui de l'œuvre dont elle est tirée (manga d'origine, série, franchise).
 * Gratuit, sans clé. En cas d'échec (service indisponible), on garde simplement l'anglais.
 */
/** Œuvres d'AniList (les titres français ne concernent que les anime et manga). */
export type AniListType = 'ANIME' | 'MANGA';

export const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
export const WIKIPEDIA_FR = 'https://fr.wikipedia.org';
const CACHE_PREFIX = 'regle-des-persos:fr:v1:';
const WEEK = 7 * 24 * 3600_000;
const PROPERTY: Record<AniListType, string> = { ANIME: 'P8729', MANGA: 'P8731' };

export interface FrenchInfo {
  title: string | null;
  /** Titre de l'article Wikipédia (pour la présentation et le lien). */
  article: string | null;
}

export interface FrenchSummary {
  text: string;
  url: string;
}

// ---------- cache ----------

const memory = new Map<string, unknown>();

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function cached<T>(key: string): T | undefined {
  if (memory.has(key)) return memory.get(key) as T;
  try {
    const raw = store()?.getItem(CACHE_PREFIX + key);
    if (!raw) return undefined;
    const e = JSON.parse(raw) as { t: number; v: T };
    if (Date.now() - e.t > WEEK) return undefined;
    memory.set(key, e.v);
    return e.v;
  } catch {
    return undefined;
  }
}

function remember(key: string, v: unknown): void {
  memory.set(key, v);
  try {
    store()?.setItem(CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), v }));
  } catch {
    /* stockage plein : le cache mémoire suffit */
  }
}

export function clearFrenchCache(): void {
  memory.clear();
  const ls = store();
  if (!ls) return;
  try {
    for (const k of Object.keys(ls)) if (k.startsWith(CACHE_PREFIX)) ls.removeItem(k);
  } catch {
    /* rien */
  }
}

// ---------- fonctions pures ----------

/** « saison 1 de L'Attaque des Titans » → « Saison 1 de L'Attaque des Titans ». */
export function capitalize(s: string): string {
  const t = s.trim();
  return t ? t.charAt(0).toLocaleUpperCase('fr') + t.slice(1) : t;
}

/** Requête SPARQL : titre français et article Wikipédia (de l'œuvre, sinon de l'œuvre d'origine). */
export function frenchQuery(type: AniListType, ids: number[]): string {
  const values = ids.map((id) => `"${Math.trunc(id)}"`).join(' ');
  return `SELECT ?al ?fr ?article ?parentArticle WHERE {
  VALUES ?al { ${values} }
  ?item wdt:${PROPERTY[type]} ?al .
  OPTIONAL { ?item rdfs:label ?fr FILTER(lang(?fr) = "fr") }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> }
  OPTIONAL { ?item wdt:P144|wdt:P179|wdt:P8345 ?parent . ?parentArticle schema:about ?parent ; schema:isPartOf <https://fr.wikipedia.org/> }
}`;
}

interface Binding {
  [name: string]: { value: string } | undefined;
}

/** Résultats SPARQL → informations par identifiant AniList (un même id peut revenir plusieurs fois). */
export function parseFrench(bindings: Binding[]): Map<number, FrenchInfo> {
  const out = new Map<number, FrenchInfo>();
  const articleName = (url: string | undefined) => {
    if (!url?.startsWith(`${WIKIPEDIA_FR}/wiki/`)) return null;
    try {
      return decodeURIComponent(url.slice(`${WIKIPEDIA_FR}/wiki/`.length));
    } catch {
      return null;
    }
  };
  for (const b of bindings) {
    const id = Number(b.al?.value);
    if (!Number.isInteger(id)) continue;
    const prev = out.get(id) ?? { title: null, article: null };
    const title = b.fr?.value ? capitalize(b.fr.value).slice(0, 300) : null;
    out.set(id, {
      title: prev.title ?? title,
      // L'article de l'œuvre elle-même passe avant celui de l'œuvre d'origine.
      article: articleName(b.article?.value) ?? prev.article ?? articleName(b.parentArticle?.value),
    });
  }
  return out;
}

// ---------- requêtes ----------

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Informations françaises pour plusieurs œuvres d'un même type, en une requête. Jamais d'erreur. */
export async function frenchInfos(type: AniListType, ids: number[]): Promise<Map<number, FrenchInfo>> {
  const out = new Map<number, FrenchInfo>();
  const missing: number[] = [];
  for (const id of new Set(ids)) {
    const hit = cached<FrenchInfo>(`${type}:${id}`);
    if (hit) out.set(id, hit);
    else missing.push(id);
  }
  if (!missing.length) return out;
  try {
    const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(frenchQuery(type, missing))}`;
    const data = (await getJson(url)) as { results?: { bindings?: Binding[] } };
    const found = parseFrench(data.results?.bindings ?? []);
    for (const id of missing) {
      const info = found.get(id) ?? { title: null, article: null };
      remember(`${type}:${id}`, info); // y compris « rien trouvé » : pas de nouvelle requête pendant une semaine
      out.set(id, info);
    }
  } catch {
    /* Wikidata indisponible : on garde les titres d'AniList */
  }
  return out;
}

/** Présentation en français (début de l'article Wikipédia). null si absente ou indisponible. */
export async function frenchSummary(article: string): Promise<FrenchSummary | null> {
  const key = `wp:${article}`;
  const hit = cached<FrenchSummary | null>(key);
  if (hit !== undefined) return hit;
  try {
    const data = (await getJson(`${WIKIPEDIA_FR}/api/rest_v1/page/summary/${encodeURIComponent(article.replace(/ /g, '_'))}`)) as {
      extract?: string;
      type?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    const text = (data.extract ?? '').trim();
    const page = data.content_urls?.desktop?.page ?? '';
    const summary = text && data.type !== 'disambiguation' && page.startsWith(`${WIKIPEDIA_FR}/`) ? { text: text.slice(0, 3000), url: page } : null;
    remember(key, summary);
    return summary;
  } catch {
    return null;
  }
}

/** Remplace les titres par leur version française quand elle existe. */
export async function withFrenchTitles<T extends { id: number; type: string; title: string }>(items: T[]): Promise<T[]> {
  const byType = (t: AniListType) => items.filter((i) => i.type === t).map((i) => i.id);
  const [anime, manga] = await Promise.all([byType('ANIME').length ? frenchInfos('ANIME', byType('ANIME')) : new Map(), byType('MANGA').length ? frenchInfos('MANGA', byType('MANGA')) : new Map()]);
  return items.map((i) => {
    const fr = i.type === 'ANIME' || i.type === 'MANGA' ? (i.type === 'ANIME' ? anime : manga).get(i.id)?.title : undefined;
    return fr ? { ...i, title: fr } : i;
  });
}

/** Lien Google Traduction (ouvert seulement si l'utilisateur clique). */
export function googleTranslateUrl(text: string): string {
  return `https://translate.google.com/?sl=en&tl=fr&op=translate&text=${encodeURIComponent(text.slice(0, 4500))}`;
}
