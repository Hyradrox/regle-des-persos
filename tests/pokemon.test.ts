/** Pokémon : places de l'équipe (comme rank_allowed dans la base) et données PokéAPI. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allowedRanks, freePokemonRank, pokemonKind, pokemonRankAllowed, slotLabel } from '../src/domain/pokemon';
import { pokemonClaimId } from '../src/domain/universe';
import { gamePools, matchesPokemon, parsePokemonData, pokemonCharacterRef, pokemonGameRef } from '../src/pokemon';

const data = parsePokemonData(JSON.parse(readFileSync('src/pokemon/data.json', 'utf8')));
const game = (slug: string) => {
  const g = data.games.find((x) => x.slug === slug);
  if (!g) throw new Error(slug);
  return g;
};

describe('places de l’équipe', () => {
  it('6 places pour l’équipe, la 7 pour un légendaire, la 8 pour un fabuleux', () => {
    expect(pokemonKind(25)).toBe('normal');
    expect(pokemonKind(150)).toBe('legendaire');
    expect(pokemonKind(151)).toBe('fabuleux');
    expect(allowedRanks(25)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(allowedRanks(150)).toEqual([7]);
    expect(freePokemonRank(25, [1, 2, 7])).toBe(3);
    expect(freePokemonRank(25, [1, 2, 3, 4, 5, 6])).toBeNull();
    expect(freePokemonRank(151, [1, 2, 3, 4, 5, 6])).toBe(8);
    expect(pokemonRankAllowed(pokemonClaimId(1, 150), 1)).toBe(false);
    expect(slotLabel(7)).toBe('Légendaire');
  });
});

describe('données PokéAPI', () => {
  it('1025 espèces nommées en français, les jeux principaux', () => {
    expect(data.species.size).toBeGreaterThanOrEqual(1025);
    expect(data.species.get(25)?.name).toBe('Pikachu');
    expect(data.species.get(4)?.name).toBe('Salamèche');
    expect(data.games.map((g) => g.slug)).toEqual(expect.arrayContaining(['red-blue', 'gold-silver', 'sword-shield', 'scarlet-violet', 'legends-za']));
    expect(game('red-blue').name).toBe('Pokémon Rouge et Bleu');
  });

  it('Rouge et Bleu : l’équipe parmi les 151 sans légendaires, 4 légendaires, Mew', () => {
    const pools = gamePools(data, game('red-blue'));
    expect(pools.team).toHaveLength(151 - 5);
    expect(pools.legendaries.map((s) => s.id)).toEqual([144, 145, 146, 150]);
    expect(pools.mythicals.map((s) => s.id)).toEqual([151]);
  });

  it('un jeu sans fabuleux dans son Pokédex propose ceux de sa génération', () => {
    const pools = gamePools(data, game('sword-shield'));
    expect(pools.mythicals.length).toBeGreaterThan(0);
    expect(pools.mythicals.every((s) => s.gen <= 8)).toBe(true);
    expect(pools.team.every((s) => s.kind === 'normal')).toBe(true);
  });

  it('références pour la base : un jeu, un Pokémon dans ce jeu ; recherche sans accents', () => {
    const rb = game('red-blue');
    const pika = data.species.get(25);
    if (!pika) throw new Error('Pikachu');
    expect(pokemonGameRef(rb)).toMatchObject({ id: 2_000_000_001, type: 'POKEJEU' });
    expect(pokemonCharacterRef(rb, pika)).toMatchObject({ id: pokemonClaimId(1, 25), name: 'Pikachu' });
    const sala = data.species.get(4);
    if (!sala) throw new Error('Salamèche');
    expect(matchesPokemon(sala, 'salameche')).toBe(true);
    expect(matchesPokemon(sala, '4')).toBe(true);
    expect(matchesPokemon(sala, 'pika')).toBe(false);
  });
});
