/**
 * Les trois sujets de l'application : anime et manga (AniList), jeux vidéo (IGDB), Pokémon
 * (PokéAPI). Les identifiants gardés dans la base sont rangés par plages, comme dans
 * supabase/schema.sql (`universe_of`), pour ne jamais se mélanger :
 *   - anime et manga : identifiants AniList (moins de 1 000 000 000) ;
 *   - jeux vidéo : 1 000 000 000 + identifiant IGDB (du jeu ou du personnage) ;
 *   - Pokémon : 2 000 000 000 + jeu (groupe de versions PokéAPI) pour un jeu ;
 *     2 000 000 000 + jeu × 10 000 + espèce pour un Pokémon réservé dans ce jeu.
 * Fonctions pures, testées dans tests/universe.test.ts.
 */
import type { MediaType } from '../types';

export type Universe = 'anime' | 'jeux' | 'pokemon';

export interface UniverseInfo {
  id: Universe;
  /** « Anime & manga », « Jeux vidéo », « Pokémon ». */
  label: string;
  emoji: string;
  /** Ce qu'on réserve : « personnage » ou « Pokémon ». */
  character: string;
  characters: string;
  /** Une œuvre du sujet : « anime », « jeu », « jeu Pokémon ». */
  work: string;
  works: string;
}

export const UNIVERSES: readonly UniverseInfo[] = [
  { id: 'anime', label: 'Anime & manga', emoji: '🎌', character: 'personnage', characters: 'personnages', work: 'anime', works: 'anime' },
  { id: 'jeux', label: 'Jeux vidéo', emoji: '🎮', character: 'personnage', characters: 'personnages', work: 'jeu', works: 'jeux' },
  { id: 'pokemon', label: 'Pokémon', emoji: '⚡', character: 'Pokémon', characters: 'Pokémon', work: 'jeu Pokémon', works: 'jeux Pokémon' },
];

export function universeInfo(u: Universe): UniverseInfo {
  return UNIVERSES.find((x) => x.id === u) ?? UNIVERSES[0];
}

export function isUniverse(v: unknown): v is Universe {
  return v === 'anime' || v === 'jeux' || v === 'pokemon';
}

export const JEUX_BASE = 1_000_000_000;
export const POKEMON_BASE = 2_000_000_000;
const SPECIES_SPAN = 10_000;

/** Sujet d'un identifiant d'œuvre ou de personnage gardé dans la base. */
export function universeOf(id: number): Universe {
  return id >= POKEMON_BASE ? 'pokemon' : id >= JEUX_BASE ? 'jeux' : 'anime';
}

/** Jeu ou personnage IGDB → identifiant de la base, et retour. */
export const fromIgdb = (igdbId: number): number => JEUX_BASE + igdbId;
export const toIgdb = (id: number): number => id - JEUX_BASE;

/** Jeu Pokémon (groupe de versions PokéAPI) → identifiant d'œuvre, et retour. */
export const pokemonGameWork = (game: number): number => POKEMON_BASE + game;
export const pokemonGameOf = (workId: number): number => workId - POKEMON_BASE;

/** Pokémon réservé dans un jeu → identifiant de la base, et retour. */
export const pokemonClaimId = (game: number, species: number): number => POKEMON_BASE + game * SPECIES_SPAN + species;
export function decodePokemonClaim(id: number): { game: number; species: number } {
  const n = id - POKEMON_BASE;
  return { game: Math.floor(n / SPECIES_SPAN), species: n % SPECIES_SPAN };
}

/** Type d'œuvre d'un identifiant d'œuvre (un anime par défaut : un manga n'a pas de top). */
export function workType(id: number): MediaType {
  const u = universeOf(id);
  return u === 'pokemon' ? 'POKEJEU' : u === 'jeux' ? 'JEU' : 'ANIME';
}

/** Adresse de la page d'une œuvre. */
export function workPath(id: number, type: MediaType = workType(id)): string {
  if (type === 'MANGA') return `/manga/${id}`;
  if (type === 'POKEJEU' || universeOf(id) === 'pokemon') return `/pokemon/${pokemonGameOf(id)}`;
  if (type === 'JEU' || universeOf(id) === 'jeux') return `/jeu/${toIgdb(id)}`;
  return `/anime/${id}`;
}

/** Les types d'œuvres d'un sujet (liste « vu / lu / joué »). */
export function universeTypes(u: Universe): MediaType[] {
  return u === 'anime' ? ['ANIME', 'MANGA'] : u === 'jeux' ? ['JEU'] : ['POKEJEU'];
}
