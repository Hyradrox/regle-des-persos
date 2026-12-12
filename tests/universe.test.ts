/** Sujets : identifiants rangés par plages (comme universe_of dans la base) et adresses des pages. */
import { describe, expect, it } from 'vitest';
import { decodePokemonClaim, fromIgdb, pokemonClaimId, pokemonGameOf, pokemonGameWork, toIgdb, universeOf, universeTypes, workPath, workType } from '../src/domain/universe';

describe('sujets', () => {
  it('chaque plage d’identifiants a son sujet', () => {
    expect(universeOf(21)).toBe('anime');
    expect(universeOf(fromIgdb(1942))).toBe('jeux');
    expect(universeOf(pokemonGameWork(1))).toBe('pokemon');
    expect(universeOf(pokemonClaimId(25, 1025))).toBe('pokemon');
    expect(toIgdb(fromIgdb(1942))).toBe(1942);
    expect(pokemonGameOf(pokemonGameWork(30))).toBe(30);
  });

  it('un Pokémon réservé encode son jeu et son espèce (et tient dans un entier de la base)', () => {
    const id = pokemonClaimId(30, 1025);
    expect(decodePokemonClaim(id)).toEqual({ game: 30, species: 1025 });
    expect(id).toBeLessThan(2 ** 31);
  });

  it('adresses des pages et types d’œuvres', () => {
    expect(workPath(21)).toBe('/anime/21');
    expect(workPath(30002, 'MANGA')).toBe('/manga/30002');
    expect(workPath(fromIgdb(1942))).toBe('/jeu/1942');
    expect(workPath(pokemonGameWork(1))).toBe('/pokemon/1');
    expect(workType(fromIgdb(1))).toBe('JEU');
    expect(universeTypes('anime')).toEqual(['ANIME', 'MANGA']);
  });
});
