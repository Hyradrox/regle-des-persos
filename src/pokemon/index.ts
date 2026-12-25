/**
 * Pokémon : espèces et jeux tirés de PokéAPI (src/pokemon/data.json, régénéré par
 * scripts/pokeapi.mjs), chargés à la demande. Images : sprites et illustrations de PokéAPI.
 */
import { artworkUrl, pokemonKind, type PokemonKind } from '../domain/pokemon';
import { pokemonClaimId, pokemonGameWork } from '../domain/universe';
import type { CharacterRef, MediaRef } from '../types';

export interface PokemonSpecies {
  id: number;
  /** Nom français. */
  name: string;
  gen: number;
  kind: PokemonKind;
}

export interface PokemonGame {
  /** Groupe de versions PokéAPI (Rouge et Bleu = 1). */
  id: number;
  slug: string;
  name: string;
  gen: number;
  year: number;
  mascots: number[];
  /** Espèces du Pokédex du jeu (DLC compris), dans l'ordre du Pokédex. */
  dex: number[];
}

export interface PokemonData {
  species: Map<number, PokemonSpecies>;
  games: PokemonGame[];
}

interface RawData {
  especes: [number, string, number, number][];
  jeux: { id: number; slug: string; nom: string; gen: number; annee: number; mascottes: number[]; dex: number[] }[];
}

/** Lecture du fichier de données (fonction pure, testée). */
export function parsePokemonData(raw: RawData): PokemonData {
  const species = new Map<number, PokemonSpecies>(raw.especes.map(([id, name, gen]) => [id, { id, name, gen, kind: pokemonKind(id) }]));
  const games = raw.jeux.map((g) => ({ id: g.id, slug: g.slug, name: g.nom, gen: g.gen, year: g.annee, mascots: g.mascottes, dex: g.dex }));
  return { species, games };
}

let loading: Promise<PokemonData> | null = null;

export function loadPokemon(): Promise<PokemonData> {
  loading ??= import('./data.json').then((m) => parsePokemonData((m.default ?? m) as unknown as RawData));
  return loading;
}

/**
 * Pokémon proposés dans un jeu, pour l'équipe de 6 : tout son Pokédex (DLC compris), légendaires et
 * fabuleux compris. Si son Pokédex n'a aucun légendaire (ou aucun fabuleux), ceux connus à sa
 * génération s'ajoutent à la fin (Épée et Bouclier n'a aucun fabuleux dans son Pokédex).
 */
export function gamePools(data: PokemonData, game: PokemonGame): { all: PokemonSpecies[]; legendaries: PokemonSpecies[]; mythicals: PokemonSpecies[] } {
  const inDex = game.dex.map((id) => data.species.get(id)).filter((s): s is PokemonSpecies => Boolean(s));
  const upToGen = [...data.species.values()].filter((s) => s.gen <= game.gen);
  const pick = (kind: PokemonKind) => {
    const own = inDex.filter((s) => s.kind === kind);
    return own.length ? own : upToGen.filter((s) => s.kind === kind);
  };
  const legendaries = pick('legendaire');
  const mythicals = pick('fabuleux');
  const inDexIds = new Set(inDex.map((s) => s.id));
  const extra = [...legendaries, ...mythicals].filter((s) => !inDexIds.has(s.id)).sort((a, b) => a.id - b.id);
  return { all: [...inDex, ...extra], legendaries, mythicals };
}

/** Le jeu, comme œuvre de la base (équipe, liste, Top 10 jeux Pokémon). */
export function pokemonGameRef(game: PokemonGame): MediaRef {
  return { id: pokemonGameWork(game.id), type: 'POKEJEU', title: game.name, image: artworkUrl(game.mascots[0] ?? 25) };
}

/** Un Pokémon réservé dans ce jeu. */
export function pokemonCharacterRef(game: PokemonGame, species: PokemonSpecies): CharacterRef {
  return { id: pokemonClaimId(game.id, species.id), name: species.name, image: artworkUrl(species.id) };
}

/** « 1ʳᵉ génération », « 2ᵉ génération »… */
export function generationLabel(gen: number): string {
  return gen === 1 ? '1ʳᵉ génération' : `${gen}ᵉ génération`;
}

/** Recherche par nom (sans accents) ou numéro. */
export function matchesPokemon(s: PokemonSpecies, query: string): boolean {
  const q = query.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (!q) return true;
  if (/^\d+$/.test(q)) return String(s.id).startsWith(q);
  return s.name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(q);
}
