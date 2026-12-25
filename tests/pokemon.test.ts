/** Pokémon : places de l'équipe (comme rank_allowed dans la base), jeux proposés et données PokéAPI. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freePokemonRank, isRetiredPokemonWork, kindLabel, pokemonGameAllowed, pokemonKind, pokemonRankAllowed, slotLabel } from '../src/domain/pokemon';
import { JEUX_POKEMON } from '../src/pokemon/kinds';
import { pokemonClaimId, pokemonGameWork } from '../src/domain/universe';
import { gamePools, matchesPokemon, parsePokemonData, pokemonCharacterRef, pokemonGameRef } from '../src/pokemon';

const data = parsePokemonData(JSON.parse(readFileSync('src/pokemon/data.json', 'utf8')));
const game = (slug: string) => {
  const g = data.games.find((x) => x.slug === slug);
  if (!g) throw new Error(slug);
  return g;
};

describe('places de l’équipe', () => {
  it('6 places, légendaires et fabuleux compris, autant qu’on veut ; la réserve pour les gains de duel', () => {
    expect(pokemonKind(25)).toBe('normal');
    expect(pokemonKind(150)).toBe('legendaire');
    expect(pokemonKind(151)).toBe('fabuleux');
    expect(kindLabel('legendaire')).toBe('Légendaire');
    expect(kindLabel('normal')).toBeNull();
    expect(freePokemonRank([1, 2, 4])).toBe(3);
    expect(freePokemonRank([1, 2, 3, 4, 5, 6])).toBeNull();
    for (const r of [1, 6, null]) expect(pokemonRankAllowed(r)).toBe(true);
    for (const r of [0, 7, 8]) expect(pokemonRankAllowed(r)).toBe(false);
    expect(slotLabel(null)).toBe('Réserve');
  });
});

describe('jeux proposés', () => {
  it('une version récente par génération, les jeux Switch sauf Let’s Go, les Légendes ; plus les anciens', () => {
    const slugs = data.games.map((g) => g.slug);
    expect(slugs).toEqual([
      'firered-leafgreen',
      'heartgold-soulsilver',
      'black-white',
      'black-2-white-2',
      'x-y',
      'omega-ruby-alpha-sapphire',
      'sun-moon',
      'ultra-sun-ultra-moon',
      'sword-shield',
      'brilliant-diamond-shining-pearl',
      'legends-arceus',
      'scarlet-violet',
      'legends-za',
    ]);
    for (const old of ['red-blue', 'yellow', 'gold-silver', 'crystal', 'ruby-sapphire', 'emerald', 'diamond-pearl', 'platinum', 'lets-go-pikachu-lets-go-eevee']) expect(slugs).not.toContain(old);
    // La liste du site (kinds.ts), celle de la base (schema.sql) et les données vont ensemble.
    expect([...JEUX_POKEMON].sort((a, b) => a - b)).toEqual(data.games.map((g) => g.id).sort((a, b) => a - b));
    const sql = readFileSync('supabase/schema.sql', 'utf8');
    expect(sql).toContain(`p_game = any (array[${JEUX_POKEMON.join(', ')}])`);
  });

  it('un jeu retiré (Rouge et Bleu) n’est plus proposé', () => {
    expect(pokemonGameAllowed(7)).toBe(true);
    expect(pokemonGameAllowed(1)).toBe(false);
    expect(isRetiredPokemonWork(pokemonGameWork(1))).toBe(true);
    expect(isRetiredPokemonWork(pokemonGameWork(25))).toBe(false);
    expect(isRetiredPokemonWork(21)).toBe(false); // un anime
  });
});

describe('données PokéAPI', () => {
  it('1025 espèces nommées en français', () => {
    expect(data.species.size).toBeGreaterThanOrEqual(1025);
    expect(data.species.get(25)?.name).toBe('Pikachu');
    expect(data.species.get(4)?.name).toBe('Salamèche');
    expect(game('firered-leafgreen').name).toBe('Pokémon Rouge Feu et Vert Feuille');
  });

  it('Rouge Feu et Vert Feuille : tout le Pokédex de 151, légendaires et Mew compris', () => {
    const pools = gamePools(data, game('firered-leafgreen'));
    expect(pools.all).toHaveLength(151);
    expect(pools.all.map((s) => s.id)).toEqual(expect.arrayContaining([25, 144, 150, 151]));
    expect(pools.legendaries.map((s) => s.id)).toEqual([144, 145, 146, 150]);
    expect(pools.mythicals.map((s) => s.id)).toEqual([151]);
  });

  it('un jeu sans fabuleux dans son Pokédex propose aussi ceux de sa génération, à la suite', () => {
    // Les jeux proposés en ont tous un (Zarude pour Épée et Bouclier) : jeu imaginaire, sans eux.
    const sw = { ...game('sword-shield'), dex: game('sword-shield').dex.filter((id) => data.species.get(id)?.kind !== 'fabuleux') };
    const pools = gamePools(data, sw);
    expect(pools.mythicals.length).toBeGreaterThan(0);
    expect(pools.mythicals.every((s) => s.gen <= 8)).toBe(true);
    expect(pools.all.length).toBe(sw.dex.length + pools.mythicals.length);
    expect(pools.all.slice(0, sw.dex.length).map((s) => s.id)).toEqual(sw.dex);
    expect(new Set(pools.all.map((s) => s.id)).size).toBe(pools.all.length);
  });

  it('références pour la base : un jeu, un Pokémon dans ce jeu ; recherche sans accents', () => {
    const frlg = game('firered-leafgreen');
    const pika = data.species.get(25);
    if (!pika) throw new Error('Pikachu');
    expect(pokemonGameRef(frlg)).toMatchObject({ id: 2_000_000_007, type: 'POKEJEU' });
    expect(pokemonCharacterRef(frlg, pika)).toMatchObject({ id: pokemonClaimId(7, 25), name: 'Pikachu' });
    const sala = data.species.get(4);
    if (!sala) throw new Error('Salamèche');
    expect(matchesPokemon(sala, 'salameche')).toBe(true);
    expect(matchesPokemon(sala, '4')).toBe(true);
    expect(matchesPokemon(sala, 'pika')).toBe(false);
  });
});
