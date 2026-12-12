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

/** Personnages d'un jeu, page par page. */
export function gameCharacterPage(backend: Backend, key: string, page: number): Promise<{ items: CharacterNode[]; hasNext: boolean }> {
  const parsed = parseGameKey(key);
  if (!parsed) return Promise.resolve({ items: [], hasNext: false });
  return parsed.source === 'wikidata' ? wikidataCharacters(parsed.q, page) : igdbCharacters(backend, parsed.id, page);
}

/**
 * Personnages d'un jeu d'IGDB. IGDB n'a pas de portrait pour beaucoup d'entre eux : on reprend
 * alors l'image de leur wiki de fans (Fandom), sinon l'image Wikipédia du même personnage, d'après
 * la fiche Wikidata liée à ce jeu IGDB.
 */
async function igdbCharacters(backend: Backend, igdbId: number, page: number): Promise<{ items: CharacterNode[]; hasNext: boolean }> {
  const call = igdbCall(backend);
  const list = await gameCharacters(call, igdbId, page);
  if (list.items.every((c) => c.image !== DEFAULT_CHARACTER)) return list;
  try {
    const game = await getGame(call, igdbId);
    if (!game) return list;
    const q = await wikidataForIgdb(igdbId, game.title).catch(() => null);
    const [portraits, fandom] = await Promise.all([
      q ? wikidataPortraits(q).catch(() => []) : [],
      fandomFor(`igdb:${igdbId}`, q, [game.title], list.items.map((c) => c.name)).catch(() => new Map<string, string>()),
    ]);
    return { ...list, items: withPortraits(list.items, portraits, fandom) };
  } catch {
    // IGDB ou Wikidata indisponible : les portraits d'IGDB seulement.
    return list;
  }
}
