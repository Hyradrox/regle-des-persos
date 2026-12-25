/**
 * « Anime complet » : AniList enregistre chaque saison comme une œuvre à part. Ici on retrouve la
 * première saison, puis toutes les suites (saisons, films, ONA), et on fusionne leurs personnages.
 *
 * - Remonter : on suit les « préquelles » qui sont des séries TV ; un film ou une ONA n'est traversé
 *   que s'il est lui-même précédé d'une série TV (film entre deux saisons). Les OVA et les films
 *   annexes (Jujutsu Kaisen 0, épisodes spéciaux…) ne deviennent jamais la « première saison ».
 * - Descendre : on suit les « suites » TV, TV courte, ONA ou film (un film peut relier deux saisons,
 *   comme Demon Slayer : le train de l'infini).
 * Une requête suit les liens sur 3 niveaux ; les longues séries en demandent 2 ou 3, puis tout est
 * en cache une semaine. Fonctions pures testées dans tests/franchise.test.ts.
 *
 * Manga : les personnages du manga (ou du light novel) d'origine sont ajoutés à ceux de l'anime,
 * pour pouvoir choisir aussi ceux qu'on ne voit que dans les scans.
 *
 * Exception : JoJo's Bizarre Adventure n'est pas réuni en un seul anime mais découpé par partie
 * (voir src/domain/jojo.ts) ; chaque partie a son manga. Les parties 8 et 9, sans anime, sont des
 * « manga ouverts » (src/domain/manga.ts) : leur top se fait sur le manga, comme celui de Gantz.
 */
import { groupJojoParts, isJojoTitle, jojoPartLabel, jojoPartTitle } from '../domain/jojo';
import { JOJO_MANGA_PARTS, openManga } from '../domain/manga';
import type { CharacterNode } from '../types';
import { gql } from './client';
import { DEFAULT_COVER, displayTitle, safeImage, toCharacter, type RawCharacterEdge, type RawTitle } from './map';

const WEEK = 7 * 24 * 3600_000;
const BACK_FORMATS = new Set(['TV', 'TV_SHORT']);
const FORWARD_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE']);
/** Longueur maximale d'une chaîne parcourue (JoJo en compte déjà 10). */
const MAX_CHAIN = 20;
/** JoJo's Bizarre Adventure, la série de 2012 : début de la chaîne complète de JoJo sur AniList. */
export const JOJO_TV_ID = 14719;

export interface SeasonInfo {
  id: number;
  title: string;
  format: string | null;
  year: number | null;
  image: string;
  /** Manga (ou light novel) d'origine de cette saison. */
  sourceIds?: number[];
}

/** Une partie de JoJo : un « anime complet » à elle seule. */
export interface FranchisePart {
  rootId: number;
  /** « Partie 3 : Stardust Crusaders » */
  label: string;
  /** « JoJo’s Bizarre Adventure – Partie 3 : Stardust Crusaders » (titre enregistré avec le top). */
  title: string;
  /** Saisons de la partie ; vide pour une partie qui n'existe qu'en manga. */
  seasons: SeasonInfo[];
  /** Partie sans anime (8, 9) : son top se fait sur le manga (`rootId` est celui du manga). */
  manga?: boolean;
}

export interface Franchise {
  rootId: number;
  seasons: SeasonInfo[];
  /** Manga d'origine : leurs personnages s'ajoutent à ceux des saisons. */
  sources?: SeasonInfo[];
  /** false : parcours économe (défilé), d'autres saisons peuvent exister. */
  complete?: boolean;
  /** Titre imposé (une partie de JoJo) ; sinon, titre de la première saison. */
  title?: string;
  /** JoJo : toutes les parties, dans l'ordre. */
  parts?: FranchisePart[];
}

interface RawNode {
  id: number;
  type: string;
  format: string | null;
  title?: RawTitle;
  coverImage?: { large?: string | null; medium?: string | null } | null;
  startDate?: { year?: number | null } | null;
  relations?: { edges: { relationType: string; node: RawNode }[] };
}

const NODE = 'id type format title { romaji english native } coverImage { large medium } startDate { year }';
const CHAIN_QUERY = `query ($id: Int) {
  Media(id: $id) {
    ${NODE}
    relations { edges { relationType(version: 2) node {
      ${NODE}
      relations { edges { relationType(version: 2) node {
        ${NODE}
        relations { edges { relationType(version: 2) node { ${NODE} } } }
      } } }
    } } }
  }
}`;

interface KnownNode {
  /** `names` : titres romaji et anglais normalisés (pour reconnaître le bon manga d'origine). */
  info: SeasonInfo & { type: string; names: string[] };
  /** Liens connus (absents pour les nœuds du dernier niveau de la requête). */
  edges?: { relationType: string; id: number; type: string; format: string | null }[];
}

/**
 * Aplatis une réponse imbriquée : chaque œuvre, avec ses liens quand ils sont fiables.
 * Au-delà de deux niveaux, AniList renvoie une liste de liens VIDE au lieu de la vraie : une liste
 * vide n'est donc retenue que pour l'œuvre demandée (niveau 0) ; ailleurs, elle vaut « inconnu ».
 */
export function collectNodes(root: RawNode, known: Map<number, KnownNode>): void {
  const visit = (n: RawNode, depth: number) => {
    const prev = known.get(n.id);
    const info = {
      id: n.id,
      type: n.type,
      title: n.title ? displayTitle(n.title) : (prev?.info.title ?? `Œuvre ${n.id}`),
      names: n.title ? [n.title.romaji, n.title.english].filter((t): t is string => Boolean(t)).map(normalizeTitle) : (prev?.info.names ?? []),
      format: n.format ?? null,
      year: n.startDate?.year ?? prev?.info.year ?? null,
      image: safeImage(n.coverImage?.large ?? n.coverImage?.medium, prev?.info.image ?? DEFAULT_COVER),
    };
    const list = n.relations?.edges.map((e) => ({ relationType: e.relationType, id: e.node.id, type: e.node.type, format: e.node.format ?? null }));
    const reliable = list && (list.length > 0 || depth === 0) ? list : undefined;
    // Les liens déjà connus (souvent plus complets, venus d'un niveau moins profond) sont gardés.
    known.set(n.id, { info, edges: prev?.edges?.length ? prev.edges : (reliable ?? prev?.edges) });
    for (const e of n.relations?.edges ?? []) visit(e.node, depth + 1);
  };
  visit(root, 0);
}

/**
 * Parcours de la chaîne (fonction pure : `load` va chercher les liens d'une œuvre si besoin).
 * Renvoie la première saison et toutes les suites, dans l'ordre chronologique.
 * `lazy` : pour la descente, seulement les liens déjà connus (aucune requête de plus) ; la
 * réponse dit alors si d'autres saisons peuvent exister (`complete: false`).
 */
export async function walkChain(startId: number, known: Map<number, KnownNode>, load: (id: number) => Promise<void>, lazy = false): Promise<Franchise> {
  const edgesOf = async (id: number) => {
    if (!known.get(id)?.edges) await load(id);
    return known.get(id)?.edges ?? [];
  };
  // 1. Remonter jusqu'à la première saison TV.
  const tvPrequel = async (id: number, avoid: Set<number>) =>
    (await edgesOf(id)).find((e) => e.relationType === 'PREQUEL' && e.type === 'ANIME' && BACK_FORMATS.has(e.format ?? '') && !avoid.has(e.id));
  let root = startId;
  const back = new Set([root]);
  for (let i = 0; i < MAX_CHAIN; i += 1) {
    let prev = await tvPrequel(root, back);
    if (!prev) {
      // Film ou ONA entre deux saisons : on le traverse s'il est précédé d'une série TV.
      for (const bridge of (await edgesOf(root)).filter((e) => e.relationType === 'PREQUEL' && e.type === 'ANIME' && (e.format === 'MOVIE' || e.format === 'ONA') && !back.has(e.id))) {
        prev = await tvPrequel(bridge.id, back);
        if (prev) break;
      }
    }
    if (!prev) break;
    root = prev.id;
    back.add(root);
  }
  // 2. Descendre : toutes les suites.
  const chain = [root];
  const queue = [root];
  const seen = new Set([root]);
  let complete = true;
  while (queue.length && chain.length < MAX_CHAIN) {
    const id = queue.shift() as number;
    const knownEdges = known.get(id)?.edges;
    if (lazy && !knownEdges) complete = false;
    for (const e of lazy ? (knownEdges ?? []) : await edgesOf(id)) {
      if (e.relationType !== 'SEQUEL' || e.type !== 'ANIME' || !FORWARD_FORMATS.has(e.format ?? '') || seen.has(e.id)) continue;
      seen.add(e.id);
      chain.push(e.id);
      queue.push(e.id);
      if (chain.length >= MAX_CHAIN) break;
    }
  }
  const seasons = chain
    .map((id, order) => ({ order, info: known.get(id)?.info }))
    .filter((x): x is { order: number; info: KnownNode['info'] } => Boolean(x.info))
    .sort((a, b) => (a.info.year ?? 9999) - (b.info.year ?? 9999) || a.order - b.order)
    .map(({ info }) => ({ ...toSeason(info), sourceIds: pickSources(info, known) }));
  const sourceIds = [...new Set(seasons.flatMap((s) => s.sourceIds))];
  const sources = sourceIds.map((id) => known.get(id)?.info).filter((x): x is KnownNode['info'] => Boolean(x)).map(toSeason);
  return { rootId: root, seasons, sources, ...(complete ? {} : { complete: false }) };
}

const toSeason = (info: KnownNode['info']): SeasonInfo => ({ id: info.id, title: info.title, format: info.format, year: info.year, image: info.image });

/** « Shingeki no Kyojin Season 2 » → « shingekinokyojinseason2 » (comparaison de titres). */
export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');
}

/** Deux titres commencent pareil (au moins 5 lettres, ou tout le plus court). */
function similar(a: string[], b: string[]): boolean {
  return a.some((x) =>
    b.some((y) => {
      let i = 0;
      while (i < x.length && i < y.length && x[i] === y[i]) i += 1;
      return i > 0 && i >= Math.min(5, x.length, y.length);
    }),
  );
}

/**
 * Manga d'origine d'une saison (liens « SOURCE ») : les manga au titre proche, sinon le seul manga
 * lié ; à défaut, le light novel. On écarte les recueils et one shots (One Piece : « WANTED! »…).
 */
export function pickSources(season: { id: number; names: string[] }, known: Map<number, KnownNode>): number[] {
  const candidates = (known.get(season.id)?.edges ?? []).filter((e) => e.relationType === 'SOURCE' && e.type === 'MANGA');
  for (const format of ['MANGA', 'NOVEL']) {
    const list = candidates.filter((e) => e.format === format && known.has(e.id));
    const close = list.filter((e) => similar(season.names, known.get(e.id)?.info.names ?? []));
    const chosen = close.length ? close : list.length === 1 ? list : [];
    if (chosen.length) return chosen.slice(0, 3).map((e) => e.id);
  }
  return [];
}

/** « 6 saisons et films », « avec le manga »… pour présenter un anime complet. */
export function franchiseSummary(f: Pick<Franchise, 'seasons' | 'sources' | 'complete'>): { seasons: string | null; manga: string | null } {
  const n = f.seasons.length;
  const books = f.sources ?? [];
  return {
    seasons: n > 1 ? `${n}${f.complete === false ? '+' : ''} saisons et films` : null,
    manga: books.length ? (books.every((b) => b.format === 'NOVEL') ? 'avec le light novel' : 'avec le manga') : null,
  };
}

/**
 * JoJo : à partir de la chaîne complète, ne garde que la partie qui contient `startId`.
 * Renvoie null si ce n'est pas JoJo ou si `startId` n'est pas dans la chaîne (une OVA à part).
 */
export function jojoPart(full: Franchise, startId: number): Franchise | null {
  if (!full.seasons.some((s) => isJojoTitle(s.title))) return null;
  const groups = groupJojoParts(full.seasons);
  const parts: FranchisePart[] = groups.map(({ n, seasons }) => ({ rootId: seasons[0].id, label: jojoPartLabel(n), title: jojoPartTitle(n), seasons }));
  // Les parties qui n'existent qu'en manga suivent (tant qu'AniList ne leur connaît pas d'anime).
  for (const m of JOJO_MANGA_PARTS) {
    if (!groups.some((g) => g.n === m.jojoPart)) parts.push({ rootId: m.id, label: jojoPartLabel(m.jojoPart), title: jojoPartTitle(m.jojoPart), seasons: [], manga: true });
  }
  const mine = parts.find((p) => p.seasons.some((s) => s.id === startId));
  if (!mine) return null;
  // Chaque partie garde son propre manga (Stardust Crusaders, Steel Ball Run…).
  const ids = new Set(mine.seasons.flatMap((s) => s.sourceIds ?? []));
  return { rootId: mine.rootId, seasons: mine.seasons, sources: (full.sources ?? []).filter((s) => ids.has(s.id)), title: mine.title, parts };
}

/** Charge une œuvre et ses liens (3 niveaux) dans `known`. */
function loader(known: Map<number, KnownNode>) {
  return async (mediaId: number) => {
    const data = await gql<{ Media: RawNode | null } | null>('chaine', CHAIN_QUERY, { id: mediaId }, WEEK);
    if (data?.Media) collectNodes(data.Media, known);
    if (!known.get(mediaId)?.edges) known.set(mediaId, { info: known.get(mediaId)?.info ?? { id: mediaId, type: 'ANIME', title: `Œuvre ${mediaId}`, format: null, year: null, image: DEFAULT_COVER, names: [] }, edges: [] });
  };
}

/**
 * Saisons et films d'un anime, à partir de n'importe laquelle de ses saisons. `lazy` (défilé) :
 * une seule requête le plus souvent, les saisons lointaines ne sont cherchées qu'à la demande.
 */
export async function getFranchise(id: number, opts: { lazy?: boolean } = {}): Promise<Franchise> {
  const known = new Map<number, KnownNode>();
  const load = loader(known);
  const f = await walkChain(id, known, load, opts.lazy);
  if (!f.seasons.some((s) => isJojoTitle(s.title))) return f;
  // JoJo : la chaîne complète part de la série de 2012 (depuis Steel Ball Run, la remontée
  // s'arrête aux ONA de Stone Ocean) ; on la reprend de là, puis on garde la bonne partie.
  const full = f.seasons.some((s) => s.id === JOJO_TV_ID) ? f : await walkChain(JOJO_TV_ID, known, load);
  return jojoPart(full, id) ?? f;
}

const ROLE_RANK: Record<string, number> = { MAIN: 0, SUPPORTING: 1, BACKGROUND: 2 };

/**
 * Fusionne les personnages de plusieurs saisons : un seul exemplaire par personnage, avec son rôle
 * le plus important ; principaux d'abord, puis par popularité.
 */
export function mergeCharacters(lists: CharacterNode[][]): CharacterNode[] {
  const byId = new Map<number, CharacterNode>();
  for (const list of lists) {
    for (const c of list) {
      const prev = byId.get(c.id);
      if (!prev) {
        byId.set(c.id, { ...c });
        continue;
      }
      if ((ROLE_RANK[c.role ?? ''] ?? 3) < (ROLE_RANK[prev.role ?? ''] ?? 3)) prev.role = c.role;
      prev.favourites = Math.max(prev.favourites ?? 0, c.favourites ?? 0);
    }
  }
  return [...byId.values()].sort((a, b) => (ROLE_RANK[a.role ?? ''] ?? 3) - (ROLE_RANK[b.role ?? ''] ?? 3) || (b.favourites ?? 0) - (a.favourites ?? 0) || a.name.localeCompare(b.name));
}

/** Une œuvre et la page de ses personnages à charger. */
export type CharacterTask = [mediaId: number, page: number];

/** Au plus 4 œuvres par requête : AniList compte chaque œuvre comme une requête (30 par minute). */
const TASKS_PER_REQUEST = 4;

/**
 * Requête groupée : pour chaque œuvre, sa page de personnages (`$s0` et `$p0`, `$s1` et `$p1`…).
 * Attention : AniList compte chaque œuvre demandée dans sa limite de requêtes par minute.
 */
export function franchiseCharactersQuery(count: number): string {
  const vars = Array.from({ length: count }, (_, i) => `$s${i}: Int, $p${i}: Int`).join(', ');
  const parts = Array.from(
    { length: count },
    (_, i) => `s${i}: Media(id: $s${i}) { characters(page: $p${i}, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) { pageInfo { hasNextPage } edges { role node { id name { full native } image { large medium } favourites } } } }`,
  ).join('\n  ');
  return `query (${vars}) {\n  ${parts}\n}`;
}

type GroupData = Record<string, { characters: { pageInfo: { hasNextPage: boolean }; edges: RawCharacterEdge[] } } | null>;

/** Personnages de quelques œuvres (une page chacune), fusionnés ; `next` : les pages suivantes. */
export async function fetchCharacters(tasks: CharacterTask[]): Promise<{ items: CharacterNode[]; next: CharacterTask[] }> {
  const list = tasks.slice(0, TASKS_PER_REQUEST);
  if (!list.length) return { items: [], next: [] };
  const variables: Record<string, unknown> = {};
  list.forEach(([id, page], i) => {
    variables[`s${i}`] = id;
    variables[`p${i}`] = page;
  });
  const data = await gql<GroupData>(`persos${list.length}`, franchiseCharactersQuery(list.length), variables, WEEK);
  const lists = list.map((_, i) => (data?.[`s${i}`]?.characters.edges ?? []).map(toCharacter));
  const next = list.filter((_, i) => data?.[`s${i}`]?.characters.pageInfo.hasNextPage).map(([id, page]): CharacterTask => [id, page + 1]);
  return { items: mergeCharacters(lists), next };
}

/**
 * Ordre de chargement des personnages d'un anime complet. Pour ménager la limite d'AniList, on
 * commence par la première saison et le manga d'origine, qui réunissent presque tous les
 * personnages (sans manga : la dernière saison, pour les nouveaux venus) ; les autres saisons
 * viennent avec « Plus de personnages ».
 */
export function characterPlan(f: Pick<Franchise, 'rootId' | 'seasons' | 'sources'>): { first: number[]; rest: number[] } {
  const ids = f.seasons.map((s) => s.id);
  const root = ids.includes(f.rootId) ? f.rootId : (ids[0] ?? f.rootId);
  const others = ids.filter((id) => id !== root);
  const sources = (f.sources ?? []).slice(0, 2).map((s) => s.id);
  const first = [root, ...(sources.length ? sources : others.slice(-1))];
  return { first, rest: others.filter((id) => !first.includes(id)) };
}

/** « Saison 1 de L'Attaque des Titans » → « L'Attaque des Titans » (titre de l'anime complet). */
export function franchiseTitle(title: string): string {
  const m = /^saison\s+\d+\s+(?:de|d['’])\s*(.+)$/i.exec(title.trim());
  if (!m) return title;
  const rest = m[1].trim();
  return rest.charAt(0).toLocaleUpperCase('fr') + rest.slice(1);
}

/**
 * Manga ouvert (src/domain/manga.ts) : il a son propre top. Ses personnages, puis ceux des anime qui
 * l'adaptent (Gantz) ; une partie de JoJo prend le titre de sa partie. `seasons` : le manga, puis
 * ses adaptations.
 */
export async function getMangaWork(mangaId: number): Promise<Franchise> {
  const known = new Map<number, KnownNode>();
  await loader(known)(mangaId);
  const self = known.get(mangaId)?.info;
  const adaptations = (known.get(mangaId)?.edges ?? [])
    .filter((e) => e.relationType === 'ADAPTATION' && e.type === 'ANIME' && FORWARD_FORMATS.has(e.format ?? ''))
    .map((e) => known.get(e.id)?.info)
    .filter((x): x is KnownNode['info'] => Boolean(x))
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  const part = openManga(mangaId)?.jojoPart;
  return {
    rootId: mangaId,
    seasons: [...(self ? [toSeason(self)] : []), ...adaptations.map(toSeason)],
    sources: [],
    ...(part ? { title: jojoPartTitle(part) } : {}),
  };
}

/**
 * Manga : l'anime complet qui l'adapte (la première série TV, sinon la plus ancienne adaptation).
 * Ses personnages s'y choisissent, avec ceux du manga. Null si aucun anime ne l'adapte.
 */
export async function animeOfManga(mangaId: number): Promise<Franchise | null> {
  const known = new Map<number, KnownNode>();
  await loader(known)(mangaId);
  const tv = (f: string | null) => (f === 'TV' || f === 'TV_SHORT' ? 0 : 1);
  const best = (known.get(mangaId)?.edges ?? [])
    .filter((e) => e.relationType === 'ADAPTATION' && e.type === 'ANIME' && FORWARD_FORMATS.has(e.format ?? ''))
    .map((e) => known.get(e.id)?.info)
    .filter((x): x is KnownNode['info'] => Boolean(x))
    .sort((a, b) => tv(a.format) - tv(b.format) || (a.year ?? 9999) - (b.year ?? 9999))[0];
  return best ? getFranchise(best.id) : null;
}
