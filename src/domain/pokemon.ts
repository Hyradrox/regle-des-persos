/**
 * Règles des équipes Pokémon, comme dans la base (`rank_allowed`, `free_rank`) : par jeu, une
 * équipe de 6 Pokémon (ni légendaires ni fabuleux), puis une place pour un légendaire (7) et une
 * pour un fabuleux (8). Fonctions pures, testées dans tests/pokemon.test.ts.
 */
import { FABULEUX, LEGENDAIRES } from '../pokemon/kinds';
import { decodePokemonClaim } from './universe';

export type PokemonKind = 'normal' | 'legendaire' | 'fabuleux';

export const TEAM_SIZE = 6;
export const LEGENDARY_RANK = 7;
export const MYTHICAL_RANK = 8;

const legendary = new Set(LEGENDAIRES);
const mythical = new Set(FABULEUX);

export function pokemonKind(species: number): PokemonKind {
  return mythical.has(species) ? 'fabuleux' : legendary.has(species) ? 'legendaire' : 'normal';
}

/** Places permises pour une espèce. */
export function allowedRanks(species: number): number[] {
  const kind = pokemonKind(species);
  return kind === 'legendaire' ? [LEGENDARY_RANK] : kind === 'fabuleux' ? [MYTHICAL_RANK] : [1, 2, 3, 4, 5, 6];
}

/** Première place libre pour cette espèce, ou null (équipe ou place spéciale déjà prise). */
export function freePokemonRank(species: number, taken: (number | null)[]): number | null {
  return allowedRanks(species).find((r) => !taken.includes(r)) ?? null;
}

/** Une place est-elle permise pour ce Pokémon réservé (identifiant de la base) ? */
export function pokemonRankAllowed(claimId: number, rank: number | null): boolean {
  return rank === null || allowedRanks(decodePokemonClaim(claimId).species).includes(rank);
}

/** « 1 » à « 6 », « Légendaire », « Fabuleux ». */
export function slotLabel(rank: number | null): string {
  if (rank === null) return 'Réserve';
  if (rank === LEGENDARY_RANK) return 'Légendaire';
  if (rank === MYTHICAL_RANK) return 'Fabuleux';
  return String(rank);
}

/** Pastille courte pour une place (badge). */
export function slotBadge(rank: number | null): string {
  if (rank === null) return 'R';
  if (rank === LEGENDARY_RANK) return 'L';
  if (rank === MYTHICAL_RANK) return 'F';
  return String(rank);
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
