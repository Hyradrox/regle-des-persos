/**
 * Jeux vidéo par Wikidata et Wikipédia : gratuit, sans compte ni clé, appelable depuis le
 * navigateur. Les jeux les plus connus sont gardés dans src/jeux/wikidata-jeux.json (régénéré par
 * scripts/jeux-wikidata.mjs) ; en direct : la recherche, la fiche d'un jeu et ses personnages, par
 * les API rapides de Wikidata (recherche et lecture, pas de SPARQL lent) et les images des articles
 * de Wikipédia en anglais. Identifiants : 1 500 000 000 + numéro Wikidata (src/domain/universe.ts).
 */
import { DEFAULT_CHARACTER, DEFAULT_COVER } from '../anilist/map';
import type { MediaCardInfo } from '../anilist/client';
import { isAllowedImage } from '../domain/rules';
import { fromWikidata } from '../domain/universe';
import type { CharacterNode } from '../types';
import { candidates, fandomImages } from '../wikis/fandom';
import { cachedGet } from '../wikis/http';

export { WikidataError } from '../wikis/http';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
export const PAGE_SIZE = 50;
/** Classes de personnages : personnage de jeu vidéo, personnage de fiction, humain de fiction. */
const CHARACTER_CLASSES = 'P31=Q1569167|P31=Q95074|P31=Q15632617';

// ---------- données brutes ----------

interface Claim {
  mainsnak?: { datavalue?: { value?: unknown } };
  qualifiers?: Record<string, { datavalue?: { value?: unknown } }[]>;
}
interface Entity {
  id: string;
  /** Présent quand la fiche n'existe pas (ou plus). */
  missing?: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  aliases?: Record<string, { value: string }[]>;
  sitelinks?: Record<string, { title: string }>;
  claims?: Record<string, Claim[]>;
}

/** Nom en français, sinon en anglais, sinon le nom commun à toutes les langues (« mul »). */
const label = (e: Entity | undefined, fallback = 'Sans titre') => (e?.labels?.fr?.value ?? e?.labels?.en?.value ?? e?.labels?.mul?.value ?? fallback).slice(0, 300);
const qNumber = (id: string) => Number(id.replace(/^Q/, ''));
const claimItems = (e: Entity | undefined, prop: string) =>
  (e?.claims?.[prop] ?? []).map((c) => (c.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id).filter((x): x is string => Boolean(x && /^Q\d+$/.test(x)));
/** Fichier d'image de la fiche (image P18, sinon logo P154), hébergé sur Wikimedia Commons. */
const commonsFile = (e: Entity | undefined) =>
  [...(e?.claims?.P18 ?? []), ...(e?.claims?.P154 ?? [])].map((c) => c.mainsnak?.datavalue?.value).find((v): v is string => typeof v === 'string' && v.length > 0 && v.length < 250) ?? null;
const firstYear = (e: Entity | undefined) => {
  const years = (e?.claims?.P577 ?? []).map((c) => Number(String((c.mainsnak?.datavalue?.value as { time?: string } | undefined)?.time ?? '').slice(1, 5))).filter((y) => y > 1950);
  return years.length ? Math.min(...years) : null;
};

/**
 * Fiches Wikidata, 50 par appel. `allSitelinks` : toutes les Wikipédias (pour classer par
 * notoriété) ; sinon seulement l'anglaise et la française.
 */
async function entities(ids: string[], props: string, allSitelinks = false): Promise<Map<string, Entity>> {
  const out = new Map<string, Entity>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const params: Record<string, string> = { action: 'wbgetentities', ids: unique.slice(i, i + 50).join('|'), props, languages: 'fr|en|mul' };
    if (!allSitelinks) params.sitefilter = 'enwiki|frwiki';
    const d = await cachedGet<{ entities: Record<string, Entity> }>(WIKIDATA_API, params);
    for (const e of Object.values(d.entities ?? {})) if (e.id && e.missing === undefined) out.set(e.id, e);
  }
  return out;
}

/** Images des articles de Wikipédia (en anglais), y compris les images non libres (couvertures, personnages). */
export async function articleImages(titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(titles)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const d = await cachedGet<{ query?: { pages?: Record<string, { title: string; thumbnail?: { source: string } }>; normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] } }>(WIKIPEDIA_API, {
      action: 'query',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '400',
      pilicense: 'any',
      redirects: '1',
      titles: batch.join('|'),
    });
    const back = new Map<string, string>();
    for (const n of [...(d.query?.normalized ?? []), ...(d.query?.redirects ?? [])]) back.set(n.to, back.get(n.from) ?? n.from);
    for (const p of Object.values(d.query?.pages ?? {})) {
      const src = p.thumbnail?.source?.split('?')[0];
      if (src && isAllowedImage(src)) out.set(back.get(p.title) ?? p.title, src);
    }
  }
  return out;
}

/** Vignettes (400 px) de fichiers de Wikimedia Commons, par nom de fichier. */
export async function commonsImages(files: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(files)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const d = await cachedGet<{ query?: { pages?: Record<string, { title: string; imageinfo?: { thumburl?: string; url?: string }[] }>; normalized?: { from: string; to: string }[] } }>(COMMONS_API, {
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url',
      iiurlwidth: '400',
      titles: batch.map((f) => `File:${f}`).join('|'),
    });
    const back = new Map((d.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of Object.values(d.query?.pages ?? {})) {
      const info = p.imageinfo?.[0];
      const src = (info?.thumburl ?? info?.url)?.split('?')[0];
      if (src && isAllowedImage(src)) out.set((back.get(p.title) ?? p.title).replace(/^File:/, ''), src);
    }
  }
  return out;
}

/**
 * Image d'un jeu : celle de son article Wikipédia, sinon celle de sa fiche (Commons). Les fiches
 * complètes sont lourdes (près de 100 Ko par jeu connu) : chargées seulement pour les jeux sans
 * image d'article, 10 au plus.
 */
async function gameImages(ents: Entity[]): Promise<Map<string, string>> {
  const titles = ents.map((e) => e.sitelinks?.enwiki?.title).filter((t): t is string => Boolean(t));
  const fromArticles = await articleImages(titles);
  const out = new Map<string, string>();
  for (const e of ents) {
    const en = e.sitelinks?.enwiki?.title;
    const img = en ? fromArticles.get(en) : undefined;
    if (img) out.set(e.id, img);
  }
  const missing = ents.filter((e) => !out.has(e.id)).slice(0, 10);
  if (!missing.length) return out;
  try {
    const toLoad = missing.filter((e) => !e.claims).map((e) => e.id);
    const loaded = toLoad.length ? await entities(toLoad, 'claims') : new Map<string, Entity>();
    const files = new Map(missing.map((e) => [e.id, commonsFile(e.claims ? e : loaded.get(e.id))]));
    const images = await commonsImages([...files.values()].filter((f): f is string => Boolean(f)));
    for (const [id, file] of files) {
      const img = file ? images.get(file) : undefined;
      if (img) out.set(id, img);
    }
  } catch {
    /* pas d'image de secours : image par défaut */
  }
  return out;
}

/** Année d'après la description courte (« jeu vidéo de 2017 », « 2017 video game »). */
const yearFromDescription = (e: Entity) => {
  const m = /\b(19[5-9]\d|20\d\d)\b/.exec(`${e.descriptions?.fr?.value ?? ''} ${e.descriptions?.en?.value ?? ''}`);
  return m ? Number(m[1]) : null;
};

/** Recherche Wikidata (index de recherche, rapide) ; renvoie les identifiants et le total. */
async function search(srsearch: string, limit: number, offset = 0): Promise<{ ids: string[]; total: number }> {
  const d = await cachedGet<{ query?: { search?: { title: string }[]; searchinfo?: { totalhits: number } } }>(WIKIDATA_API, {
    action: 'query',
    list: 'search',
    srsearch,
    srlimit: String(limit),
    sroffset: String(offset),
    srprop: '',
  });
  return { ids: (d.query?.search ?? []).map((s) => s.title).filter((t) => /^Q\d+$/.test(t)), total: d.query?.searchinfo?.totalhits ?? 0 };
}

// ---------- jeux ----------

/** Les jeux les plus connus (fichier généré), chargés à la demande. */
type Snapshot = [q: number, titre: string, annee: number | null, popularite: number, persos: number, image: string | null][];
let snapshot: Promise<Snapshot> | null = null;
export function loadSnapshot(): Promise<Snapshot> {
  snapshot ??= import('./wikidata-jeux.json').then((m) => ((m.default ?? m) as unknown as { jeux: Snapshot }).jeux);
  return snapshot;
}

export function snapshotCard([q, titre, annee, , , image]: Snapshot[number]): MediaCardInfo {
  return { id: fromWikidata(q), type: 'JEU', title: titre, image: image && isAllowedImage(image) ? image : DEFAULT_COVER, format: null, year: annee, genres: [], score: null };
}

export type WikidataSort = 'populaires' | 'recents';

/** Jeux classés (populaires : nombre de Wikipédias ; récents : année). `persos` : avec au moins 3 personnages. */
export async function snapshotPage(page: number, sort: WikidataSort, withCharacters: boolean): Promise<{ items: MediaCardInfo[]; hasNext: boolean }> {
  const all = (await loadSnapshot()).filter((g) => !withCharacters || g[4] >= 3);
  const sorted = sort === 'recents' ? [...all].sort((a, b) => (b[2] ?? 0) - (a[2] ?? 0) || b[3] - a[3]) : all;
  const slice = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { items: slice.map(snapshotCard), hasNext: page * PAGE_SIZE < sorted.length };
}

/** Recherche de jeux (titre en français ou en anglais). */
export async function searchWikidataGames(q: string): Promise<MediaCardInfo[]> {
  const text = q.replace(/["\\]/g, ' ').trim().slice(0, 80);
  if (text.length < 2) return [];
  const { ids } = await search(`${text} haswbstatement:P31=Q7889`, 30);
  // Sans les propriétés (trop lourdes pour 30 jeux) : l'année et l'image viennent d'ailleurs.
  const ents = await entities(ids, 'labels|descriptions|sitelinks', true);
  const known = new Map((await loadSnapshot()).map((g) => [`Q${g[0]}`, g]));
  const found = ids.map((id) => ents.get(id)).filter((e): e is Entity => Boolean(e));
  const images = await gameImages(found.filter((e) => !known.get(e.id)?.[5]));
  return found
    .sort((a, b) => Object.keys(b.sitelinks ?? {}).length - Object.keys(a.sitelinks ?? {}).length)
    .map((e) => {
      const k = known.get(e.id);
      const image = images.get(e.id) ?? (k?.[5] && isAllowedImage(k[5]) ? k[5] : DEFAULT_COVER);
      return { id: fromWikidata(qNumber(e.id)), type: 'JEU' as const, title: label(e), image, format: null, year: k?.[2] ?? yearFromDescription(e), genres: [], score: null };
    });
}

export interface WikidataGame extends MediaCardInfo {
  q: number;
  description: string | null;
  /** Article de Wikipédia en français (présentation en français). */
  articleFr: string | null;
  platforms: string[];
  developers: string[];
}

export async function getWikidataGame(q: number): Promise<WikidataGame | null> {
  const ents = await entities([`Q${q}`], 'labels|descriptions|sitelinks|claims');
  const e = ents.get(`Q${q}`);
  // Seulement un jeu vidéo (comme la recherche et la liste des jeux connus).
  if (!e || !claimItems(e, 'P31').includes('Q7889')) return null;
  const genres = claimItems(e, 'P136').slice(0, 4);
  const devs = claimItems(e, 'P178').slice(0, 4);
  const platforms = claimItems(e, 'P400').slice(0, 10);
  const names = await entities([...genres, ...devs, ...platforms], 'labels');
  const image = (await gameImages([e])).get(e.id);
  return {
    q,
    id: fromWikidata(q),
    type: 'JEU',
    title: label(e),
    image: image ?? DEFAULT_COVER,
    format: null,
    year: firstYear(e),
    genres: genres.map((g) => label(names.get(g), '')).filter(Boolean),
    score: null,
    description: e.descriptions?.fr?.value ?? null,
    articleFr: e.sitelinks?.frwiki?.title ?? null,
    platforms: platforms.map((p) => label(names.get(p), '')).filter(Boolean),
    developers: devs.map((d) => label(names.get(d), '')).filter(Boolean),
  };
}

/**
 * Personnages d'un jeu, 50 par page : d'abord ceux de sa fiche (propriété « personnages », les
 * principaux), puis ceux « présents dans » le jeu ; les plus connus d'abord. Image : celle de leur
 * article Wikipédia, sinon une image par défaut.
 */
export async function wikidataCharacters(q: number, page: number): Promise<{ items: CharacterNode[]; hasNext: boolean; english: Record<number, string> }> {
  // Les principaux : seulement la propriété « personnages » (P674), pas toute la fiche du jeu.
  const main =
    page === 1 ? claimItems({ id: `Q${q}`, claims: (await cachedGet<{ claims?: Record<string, Claim[]> }>(WIKIDATA_API, { action: 'wbgetclaims', entity: `Q${q}`, property: 'P674' })).claims }, 'P674') : [];
  const found = await search(`haswbstatement:P1441=Q${q} haswbstatement:${CHARACTER_CLASSES}`, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const ids = [...new Set([...main, ...found.ids])];
  const ents = await entities(ids, 'labels|sitelinks', true);
  const titles = ids.map((id) => ents.get(id)?.sitelinks?.enwiki?.title).filter((t): t is string => Boolean(t));
  const images = await articleImages(titles);
  const fame = (id: string) => Object.keys(ents.get(id)?.sitelinks ?? {}).length + (main.includes(id) ? 100 : 0);
  // Nom anglais de chacun : pour chercher ensuite son image dans le wiki de fans (sans attendre ici).
  const english = (id: string) => ents.get(id)?.labels?.en?.value ?? ents.get(id)?.labels?.mul?.value ?? label(ents.get(id), id);
  const known = ids.filter((id) => ents.has(id));
  const items = known
    .sort((a, b) => fame(b) - fame(a))
    .map((id): CharacterNode => {
      const e = ents.get(id);
      const en = e?.sitelinks?.enwiki?.title;
      return { id: fromWikidata(qNumber(id)), name: label(e, id).slice(0, 200), nativeName: null, image: (en && images.get(en)) || DEFAULT_CHARACTER, role: main.includes(id) ? 'MAIN' : null };
    });
  return { items, hasNext: page * PAGE_SIZE < found.total, english: Object.fromEntries(known.map((id) => [fromWikidata(qNumber(id)), english(id)])) };
}

// ---------- portraits pour les jeux d'IGDB ----------

/** Nom simplifié pour comparer : sans accents, parenthèses, ponctuation ni majuscules. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Fiche Wikidata d'un jeu d'IGDB : celle dont la propriété « IGDB game ID » (P5794) porte son
 * numéro IGDB (qualificatif P9043). Correspondance exacte, pas une simple ressemblance de titre.
 */
export async function wikidataForIgdb(igdbId: number, title: string): Promise<number | null> {
  const text = plain(title).slice(0, 80);
  if (text.length < 2) return null;
  const { ids } = await search(`${text} haswbstatement:P5794`, 8);
  for (const id of ids) {
    const d = await cachedGet<{ claims?: Record<string, Claim[]> }>(WIKIDATA_API, { action: 'wbgetclaims', entity: id, property: 'P5794' });
    if ((d.claims?.P5794 ?? []).some((c) => (c.qualifiers?.P9043 ?? []).some((v) => String(v.datavalue?.value) === String(igdbId)))) return qNumber(id);
  }
  return null;
}

export interface Portrait {
  /** Tous ses noms : français, anglais, nom commun, alias. */
  names: string[];
  image: string;
  /** Personnage principal (propriété « personnages » du jeu). */
  main: boolean;
  /** Rattaché à la série du jeu (« The Witcher »), pas au jeu lui-même : second choix. */
  series: boolean;
}

/**
 * Personnages d'une fiche de jeu Wikidata qui ont une image (celle de leur article Wikipédia) :
 * ceux du jeu, puis ceux de sa série (propriété « fait partie de la série », P179).
 */
export async function wikidataPortraits(q: number): Promise<Portrait[]> {
  const claims = (property: string) => cachedGet<{ claims?: Record<string, Claim[]> }>(WIKIDATA_API, { action: 'wbgetclaims', entity: `Q${q}`, property });
  const characters = (work: string) => search(`haswbstatement:P1441=${work} haswbstatement:${CHARACTER_CLASSES}`, PAGE_SIZE);
  const main = claimItems({ id: `Q${q}`, claims: (await claims('P674')).claims }, 'P674');
  const found = await characters(`Q${q}`);
  const inGame = new Set([...main, ...found.ids]);
  const series = claimItems({ id: `Q${q}`, claims: (await claims('P179')).claims }, 'P179').slice(0, 2);
  const inSeries = (await Promise.all(series.map(characters))).flatMap((r) => r.ids);
  const ids = [...new Set([...inGame, ...inSeries])];
  const ents = await entities(ids, 'labels|aliases|sitelinks');
  const images = await articleImages(ids.map((id) => ents.get(id)?.sitelinks?.enwiki?.title).filter((t): t is string => Boolean(t)));
  return ids.flatMap((id): Portrait[] => {
    const e = ents.get(id);
    const en = e?.sitelinks?.enwiki?.title;
    const image = en ? images.get(en) : undefined;
    if (!e || !image) return [];
    const names = [...Object.values(e.labels ?? {}).map((l) => l.value), ...Object.values(e.aliases ?? {}).flatMap((a) => a.map((x) => x.value))];
    return [{ names, image, main: main.includes(id), series: !inGame.has(id) }];
  });
}

/** Titres retirés en tête d'un nom pour comparer (« Princess Zelda » ↔ « Zelda »). */
const TITLES = new Set(
  'the le la les princess prince king queen lord lady sir dame dr doctor professor prof captain general commander master mister mr mrs ms miss agent father mother uncle aunt emperor empress saint st princesse roi reine docteur capitaine professeur maitre'.split(' '),
);
function nameKeys(name: string): string[] {
  const words = plain(name).split(' ').filter(Boolean);
  let i = 0;
  while (i < words.length - 1 && TITLES.has(words[i])) i += 1;
  return [...new Set([words.join(' '), words.slice(i).join(' ')])].filter((k) => k.length >= 2);
}

/**
 * Complète les personnages d'IGDB sans portrait avec l'image de leur wiki de fans (`fandom`, par
 * nom), sinon avec l'image Wikipédia du même personnage
 * (même nom ou alias, à un titre près ; d'abord dans le jeu, puis dans sa série ; rien en cas
 * de doute entre deux images), puis les
 * range : principaux d'abord, puis ceux qui ont une image.
 */
export function withPortraits(items: CharacterNode[], portraits: Portrait[], fandom: Map<string, string> = new Map()): CharacterNode[] {
  const index = (pool: Portrait[]) => {
    const byKey = new Map<string, Portrait[]>();
    for (const p of pool) for (const k of new Set(p.names.flatMap(nameKeys))) byKey.set(k, [...(byKey.get(k) ?? []), p]);
    return (name: string) => [...new Set(nameKeys(name).flatMap((k) => byKey.get(k) ?? []))];
  };
  // D'abord les personnages du jeu ; ceux de la série seulement si le jeu n'en a aucun de ce nom.
  const inGame = index(portraits.filter((p) => !p.series));
  const inSeries = index(portraits.filter((p) => p.series));
  const done = items.map((c): CharacterNode => {
    const fromGame = inGame(c.name);
    const candidates = fromGame.length ? fromGame : inSeries(c.name);
    const found = new Set(candidates.map((p) => p.image)).size === 1 ? candidates : [];
    // Portrait d'IGDB, sinon celui du wiki de fans, sinon celui de Wikipédia.
    const image = c.image !== DEFAULT_CHARACTER ? c.image : (fandom.get(c.name) ?? found[0]?.image ?? c.image);
    return { ...c, image, role: found.some((p) => p.main) ? 'MAIN' : c.role };
  });
  const rank = (c: CharacterNode) => (c.role === 'MAIN' ? 0 : 2) + (c.image === DEFAULT_CHARACTER ? 1 : 0);
  return done
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
    .map((x) => x.c);
}

// ---------- wikis de fans ----------

/**
 * Wikis de fans d'une œuvre d'après Wikidata (« Fandom article ID », P6262) : la fiche elle-même,
 * puis ses parents : série (P179), œuvre d'origine (P144 : le manga ou le roman d'un anime),
 * franchise (P8345). Avec les titres anglais de ces fiches, pour deviner le wiki à défaut.
 */
export async function fandomLinks(q: number): Promise<{ ids: string[]; titles: string[] }> {
  const claims = async (entity: string, property: string) => (await cachedGet<{ claims?: Record<string, Claim[]> }>(WIKIDATA_API, { action: 'wbgetclaims', entity, property })).claims;
  const strings = (c: Record<string, Claim[]> | undefined) => (c?.P6262 ?? []).map((x) => x.mainsnak?.datavalue?.value).filter((v): v is string => typeof v === 'string');
  const self = `Q${q}`;
  const [own, series, basedOn, franchise] = await Promise.all([claims(self, 'P6262'), claims(self, 'P179'), claims(self, 'P144'), claims(self, 'P8345')]);
  const parents = [
    ...new Set([
      ...claimItems({ id: self, claims: series }, 'P179').slice(0, 2),
      ...claimItems({ id: self, claims: basedOn }, 'P144').slice(0, 2),
      ...claimItems({ id: self, claims: franchise }, 'P8345').slice(0, 1),
    ]),
  ]
    .filter((id) => id !== self)
    .slice(0, 4);
  // Un parent illisible n'empêche pas les autres.
  const inParents = (await Promise.all(parents.map((id) => claims(id, 'P6262').catch(() => undefined)))).flatMap(strings);
  const ents = await entities([...parents, self], 'labels');
  const titles = [...parents, self].map((id) => ents.get(id)?.labels?.en?.value ?? ents.get(id)?.labels?.mul?.value).filter((t): t is string => Boolean(t));
  return { ids: [...strings(own), ...inParents], titles };
}

/** Fiche Wikidata d'un anime ou d'un manga d'AniList (identifiants AniList : P8729, P8731). */
export async function wikidataForAniList(type: 'ANIME' | 'MANGA', id: number): Promise<number | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const { ids } = await search(`haswbstatement:${type === 'ANIME' ? 'P8729' : 'P8731'}=${id}`, 1);
  return ids[0] ? qNumber(ids[0]) : null;
}

/** Images du wiki de fans d'un jeu pour ces noms (`titles` : titres en plus pour deviner le wiki). */
export async function fandomFor(gameKey: string, q: number | null, titles: string[], names: string[]): Promise<Map<string, string>> {
  const links = q ? await fandomLinks(q).catch(() => ({ ids: [], titles: [] })) : { ids: [], titles: [] };
  return fandomImages(gameKey, candidates(links.ids, [...links.titles, ...titles]), names);
}
