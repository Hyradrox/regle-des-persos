/**
 * Source des jeux vidéo. Par défaut : Wikidata et Wikipédia (gratuit, sans compte ni clé). Ou
 * IGDB (plus complet, demande l'étape Twitch du guide) : l'administrateur la choisit dans la page
 * Administration (réglage de la famille, lu au chargement de la session). Un jeu garde sa source
 * dans son adresse (« /jeu/Q123 » : Wikidata ; « /jeu/1942 » : IGDB) : les personnages déjà
 * réservés restent valables si l'on change de source.
 */
import type { MediaCardInfo } from '../anilist/client';
import { DEFAULT_CHARACTER } from '../anilist/map';
import type { Backend } from '../backend/types';
import { parseGameKey, toIgdb } from '../domain/universe';
import type { CharacterNode } from '../types';
import { gameCharacters, getGame, popularGames as igdbPopular, gamesWithCharacters, searchGames as igdbSearch } from './client';
import { fandomFor, getWikidataGame, searchWikidataGames, snapshotPage, wikidataCharacters, wikidataForIgdb, wikidataPortraits, withPortraits, type WikidataSort } from './wikidata';

export type GameSourceId = 'wikidata' | 'igdb';

/** Source à défaut de réglage de la famille (ancienne base, mode démo) : VITE_JEUX_SOURCE, sinon Wikidata. */
export const BUILD_GAME_SOURCE: GameSourceId = String(import.meta.env.VITE_JEUX_SOURCE ?? '').trim() === 'igdb' ? 'igdb' : 'wikidata';

let current: GameSourceId = BUILD_GAME_SOURCE;
/** Source en cours (réglage de la famille). */
export function gameSource(): GameSourceId {
  return current;
}
/** Appelé au chargement de la session avec le réglage de la famille. */
export function setGameSource(source: GameSourceId | null | undefined): void {
  current = source ?? BUILD_GAME_SOURCE;
}

/** Classements proposés (le premier est celui de tout le monde). */
export const GAME_SORTS: Record<GameSourceId, { id: string; label: string }[]> = {
  wikidata: [
    { id: 'populaires', label: 'Les plus connus' },
    { id: 'recents', label: 'Les plus récents' },
  ],
  igdb: [
    { id: 'populaires', label: 'Les plus populaires' },
    { id: 'notes', label: 'Les mieux notés' },
  ],
};

export const SOURCE_CREDIT: Record<GameSourceId, { label: string; url: string }> = {
  wikidata: { label: 'Wikidata et Wikipédia', url: 'https://www.wikidata.org' },
  igdb: { label: 'IGDB.com', url: 'https://www.igdb.com' },
};

/** Nom de la source pour un message (« Wikidata ne liste aucun personnage… »). */
export const SOURCE_NAME: Record<GameSourceId, string> = { wikidata: 'Wikidata', igdb: 'IGDB' };

export interface GameDetail extends MediaCardInfo {
  /** Clé de l'adresse : « Q123 » (Wikidata) ou « 1942 » (IGDB). */
  key: string;
  source: GameSourceId;
  /** Courte description en français (Wikidata). */
  description: string | null;
  /** Article de Wikipédia en français : présentation en français. */
  articleFr: string | null;
  /** Résumé en anglais (IGDB). */
  summaryEn: string | null;
  platforms: string[];
  developers: string[];
}

/** Source d'un jeu d'après sa clé (celle de l'adresse, pas forcément la source par défaut). */
export function sourceOfKey(key: string): GameSourceId {
  return parseGameKey(key)?.source ?? gameSource();
}

const igdbCall = (backend: Backend) => (r: Parameters<Backend['jeux']>[0]) => backend.jeux(r);
const igdbSort = (sort: string) => (sort === 'notes' ? 'notes' : 'populaires');
const wdSort = (sort: string): WikidataSort => (sort === 'recents' ? 'recents' : 'populaires');

/** Jeux classés, 50 par page (Explorer). */
export function popularGames(backend: Backend, page: number, sort: string): Promise<{ items: MediaCardInfo[]; hasNext: boolean }> {
  return gameSource() === 'igdb' ? igdbPopular(igdbCall(backend), page, igdbSort(sort)) : snapshotPage(page, wdSort(sort), false);
}

/** Jeux du défilé : seulement ceux qui ont des personnages. */
export async function defileGames(backend: Backend, page: number, sort: string): Promise<{ items: MediaCardInfo[]; hasNext: boolean }> {
  if (gameSource() === 'wikidata') return snapshotPage(page, wdSort(sort), true);
  const call = igdbCall(backend);
  const list = await igdbPopular(call, page, igdbSort(sort));
  const withChars = await gamesWithCharacters(
    call,
    list.items.map((g) => toIgdb(g.id)),
  );
  return { items: list.items.filter((g) => withChars.has(toIgdb(g.id))), hasNext: list.hasNext };
}

export function searchGames(backend: Backend, q: string): Promise<MediaCardInfo[]> {
  return gameSource() === 'igdb' ? igdbSearch(igdbCall(backend), q) : searchWikidataGames(q);
}

/** Fiche d'un jeu, d'après la clé de son adresse. */
export async function gameDetail(backend: Backend, key: string): Promise<GameDetail | null> {
  const parsed = parseGameKey(key);
  if (!parsed) return null;
  if (parsed.source === 'wikidata') {
    const g = await getWikidataGame(parsed.q);
    return g ? { ...g, key, source: 'wikidata', summaryEn: null } : null;
  }
  const g = await getGame(igdbCall(backend), parsed.id);
  if (!g) return null;
  const { id, type, title, image, format, year, genres, score, platforms, developers, summary } = g;
  return { id, type, title, image, format, year, genres, score, platforms, developers, key, source: 'igdb', description: null, articleFr: null, summaryEn: summary };
}

export interface CharacterPage {
  items: CharacterNode[];
  hasNext: boolean;
  /** Source Wikidata : nom anglais de chaque personnage (pour son wiki de fans). */
  english?: Record<number, string>;
}

/** Personnages d'un jeu, page par page, tels que la source les donne (rapide : rien d'autre à attendre). */
export function gameCharacterPage(backend: Backend, key: string, page: number): Promise<CharacterPage> {
  const parsed = parseGameKey(key);
  if (!parsed) return Promise.resolve({ items: [], hasNext: false });
  return parsed.source === 'wikidata' ? wikidataCharacters(parsed.q, page) : gameCharacters(igdbCall(backend), parsed.id, page);
}

/**
 * Portraits manquants, cherchés ensuite (la liste est déjà affichée) : image du wiki de fans
 * (Fandom), sinon, pour IGDB, image Wikipédia du même personnage d'après la fiche Wikidata liée
 * au jeu. Ne change ni la liste ni son ordre ; jamais d'erreur (au pire, rien de plus).
 */
export async function betterCharacterImages(backend: Backend, key: string, page: CharacterPage): Promise<CharacterNode[]> {
  const parsed = parseGameKey(key);
  if (!parsed || page.items.every((c) => c.image !== DEFAULT_CHARACTER)) return page.items;
  try {
    if (parsed.source === 'wikidata') {
      const english = (c: CharacterNode) => page.english?.[c.id] ?? c.name;
      const fandom = await fandomFor(`wd:${parsed.q}`, parsed.q, [], page.items.map(english));
      return page.items.map((c) => (c.image === DEFAULT_CHARACTER && fandom.get(english(c)) ? { ...c, image: fandom.get(english(c)) as string } : c));
    }
    const call = igdbCall(backend);
    const game = await getGame(call, parsed.id);
    if (!game) return page.items;
    const q = await wikidataForIgdb(parsed.id, game.title).catch(() => null);
    const [portraits, fandom] = await Promise.all([
      q ? wikidataPortraits(q).catch(() => []) : [],
      fandomFor(`igdb:${parsed.id}`, q, [game.title], page.items.map((c) => c.name)).catch(() => new Map<string, string>()),
    ]);
    const better = new Map(withPortraits(page.items, portraits, fandom).map((c) => [c.id, c]));
    return page.items.map((c) => better.get(c.id) ?? c);
  } catch {
    // Wikidata, Fandom ou le relais indisponible : les images de la source seulement.
    return page.items;
  }
}
