/**
 * Règles des équipes Pokémon, comme dans la base (`rank_allowed`, `free_rank`,
 * `pokemon_game_allowed`) : une équipe de 6 par jeu, avec autant de légendaires et de fabuleux
 * qu'on veut, et seulement dans les jeux proposés. Fonctions pures, testées dans tests/pokemon.test.ts.
 */
import { FABULEUX, JEUX_POKEMON, LEGENDAIRES } from '../pokemon/kinds';
import { pokemonGameOf, universeOf } from './universe';

export type PokemonKind = 'normal' | 'legendaire' | 'fabuleux';

export const TEAM_SIZE = 6;
export const TEAM_RANKS: readonly number[] = [1, 2, 3, 4, 5, 6];

const legendary = new Set(LEGENDAIRES);
const mythical = new Set(FABULEUX);
const games = new Set(JEUX_POKEMON);

export function pokemonKind(species: number): PokemonKind {
  return mythical.has(species) ? 'fabuleux' : legendary.has(species) ? 'legendaire' : 'normal';
}

/** « Légendaire », « Fabuleux », ou rien. */
export function kindLabel(kind: PokemonKind): string | null {
  return kind === 'legendaire' ? 'Légendaire' : kind === 'fabuleux' ? 'Fabuleux' : null;
}

/** Jeu encore proposé (groupe de versions PokéAPI) ? Les anciens jeux ont été retirés. */
export function pokemonGameAllowed(game: number): boolean {
  return games.has(game);
}

/** Une œuvre de la base (top, liste) est-elle un jeu Pokémon retiré du site ? */
export function isRetiredPokemonWork(workId: number): boolean {
  return universeOf(workId) === 'pokemon' && !pokemonGameAllowed(pokemonGameOf(workId));
}

/** Première place libre de l'équipe (1 à 6), ou null : équipe complète. */
export function freePokemonRank(taken: (number | null)[]): number | null {
  return TEAM_RANKS.find((r) => !taken.includes(r)) ?? null;
}

/** Une place est-elle permise dans une équipe ? (null : réserve, pour un Pokémon gagné en duel.) */
export function pokemonRankAllowed(rank: number | null): boolean {
  return rank === null || TEAM_RANKS.includes(rank);
}

/** « 1 » à « 6 », « Réserve ». */
export function slotLabel(rank: number | null): string {
  return rank === null ? 'Réserve' : String(rank);
}

/** Pastille courte pour une place (badge). */
export function slotBadge(rank: number | null): string {
  return rank === null ? 'R' : String(rank);
}

/** Images de PokéAPI : sprite (petit, pour les grilles) et illustration officielle. */
const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
export const spriteUrl = (species: number): string => `${SPRITES}${species}.png`;
export const artworkUrl = (species: number): string => `${SPRITES}other/official-artwork/${species}.png`;

/** Les images d'un Pokémon chez PokéAPI (illustration, chromatique, modèle 3D HOME, sprite). */
export function pokemonImages(species: number): { url: string; label: string }[] {
  return [
    { url: artworkUrl(species), label: 'Illustration officielle' },
    { url: `${SPRITES}other/official-artwork/shiny/${species}.png`, label: 'Illustration chromatique' },
    { url: `${SPRITES}other/home/${species}.png`, label: 'Modèle HOME' },
    { url: `${SPRITES}other/home/shiny/${species}.png`, label: 'Modèle HOME chromatique' },
    { url: spriteUrl(species), label: 'Sprite' },
    { url: `${SPRITES}shiny/${species}.png`, label: 'Sprite chromatique' },
  ];
}
