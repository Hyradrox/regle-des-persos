/**
 * Régénère les données Pokémon depuis PokéAPI (https://pokeapi.co, GraphQL) :
 *   - src/pokemon/data.json : espèces (nom français, génération, légendaire ou fabuleux) et jeux
 *     (nom français, génération, Pokédex du jeu) ;
 *   - supabase/schema.sql : listes des légendaires et des fabuleux, et des jeux proposés (entre
 *     les marqueurs POKEMON) ;
 *   - src/pokemon/kinds.ts : les mêmes listes pour le site.
 * Usage : node scripts/pokeapi.mjs (à relancer quand un nouveau jeu sort, après l'avoir ajouté à GAMES).
 * PokéAPI demande de garder ses données en cache plutôt que de les redemander sans cesse : d'où ce
 * fichier, régénéré à la main, au lieu d'appels à chaque visite.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const API = 'https://graphql.pokeapi.co/v1beta2';

/**
 * Jeux retenus (groupes de versions PokéAPI), choisis par la famille : une version récente par
 * génération (remakes compris), tous les jeux Switch sauf Let's Go, et les Légendes. Les anciens
 * (Rouge et Bleu, Or et Argent, Rubis et Saphir, Diamant et Perle…) ne sont plus proposés.
 * Année de sortie en France et mascottes.
 */
const GAMES = [
  { id: 7, annee: 2004, mascottes: [6, 3] }, // Rouge Feu et Vert Feuille
  { id: 10, annee: 2010, mascottes: [250, 249] }, // Or HeartGold et Argent SoulSilver
  { id: 11, annee: 2011, mascottes: [643, 644] }, // Noir et Blanc
  { id: 14, annee: 2012, mascottes: [646] }, // Noir 2 et Blanc 2
  { id: 15, annee: 2013, mascottes: [716, 717] }, // X et Y
  { id: 16, annee: 2014, mascottes: [383, 382] }, // Rubis Oméga et Saphir Alpha
  { id: 17, annee: 2016, mascottes: [791, 792] }, // Soleil et Lune
  { id: 18, annee: 2017, mascottes: [800] }, // Ultra-Soleil et Ultra-Lune
  { id: 20, annee: 2019, mascottes: [888, 889] }, // Épée et Bouclier
  { id: 23, annee: 2021, mascottes: [483, 484] }, // Diamant Étincelant et Perle Scintillante
  { id: 24, annee: 2022, mascottes: [493] }, // Légendes : Arceus
  { id: 25, annee: 2022, mascottes: [1007, 1008] }, // Écarlate et Violet
  { id: 30, annee: 2025, mascottes: [718] }, // Légendes : Z-A
];

async function query(q) {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) });
  const body = await res.json();
  if (body.errors) throw new Error(JSON.stringify(body.errors));
  return body.data;
}

const { pokemonspecies } = await query(`{
  pokemonspecies(order_by: {id: asc}) {
    id name generation_id is_legendary is_mythical
    pokemonspeciesnames(where: {language: {name: {_eq: "fr"}}}) { name }
  }
}`);
const especes = pokemonspecies.map((s) => [s.id, s.pokemonspeciesnames[0]?.name ?? s.name, s.generation_id, s.is_mythical ? 2 : s.is_legendary ? 1 : 0]);

const { versiongroup } = await query(`{
  versiongroup(where: {id: {_in: [${GAMES.map((g) => g.id).join(',')}]}}) {
    id name generation_id
    versions(order_by: {id: asc}) { versionnames(where: {language: {name: {_eq: "fr"}}}) { name } name }
    pokedexversiongroups(order_by: {pokedex_id: asc}) { pokedex { pokemondexnumbers(order_by: {pokedex_number: asc}) { pokemon_species_id } } }
  }
}`);
const byId = new Map(versiongroup.map((g) => [g.id, g]));
const jeux = GAMES.map(({ id, annee, mascottes }) => {
  const g = byId.get(id);
  if (!g) throw new Error(`Jeu ${id} absent de PokéAPI`);
  const versions = g.versions.map((v) => v.versionnames[0]?.name ?? v.name);
  const dex = [...new Set(g.pokedexversiongroups.flatMap((p) => p.pokedex.pokemondexnumbers.map((n) => n.pokemon_species_id)))];
  return { id, slug: g.name, nom: `Pokémon ${versions.join(' et ')}`, gen: g.generation_id, annee, mascottes, dex };
});

writeFileSync('src/pokemon/data.json', JSON.stringify({ source: 'PokéAPI (https://pokeapi.co)', genere: new Date().toISOString().slice(0, 10), especes, jeux }) + '\n');

// Jeux proposés, vérifiés par la base : une équipe ne se compose que dans l'un d'eux.
// (Les légendaires et fabuleux vont dans l'équipe comme les autres : la base n'en a plus besoin.)
const sql = readFileSync('supabase/schema.sql', 'utf8');
const block = `-- POKEMON:DEBUT (généré par scripts/pokeapi.mjs, ne pas modifier à la main)
create or replace function public.pokemon_game_allowed(p_game integer)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_game = any (array[${GAMES.map((g) => g.id).join(', ')}]) $$;
drop function if exists public.pokemon_kind(integer);
-- POKEMON:FIN`;
if (!sql.includes('-- POKEMON:DEBUT')) throw new Error('Marqueurs POKEMON absents de supabase/schema.sql');
writeFileSync('supabase/schema.sql', sql.replace(/-- POKEMON:DEBUT[\s\S]*?-- POKEMON:FIN/, () => block)); // fonction : « $$ » reste tel quel
// Mêmes listes pour l'application (petit module, chargé partout ; le reste des données est chargé à la demande).
const list = (k) => especes.filter((e) => e[3] === k).map((e) => e[0]);
writeFileSync(
  'src/pokemon/kinds.ts',
  `/** Généré par scripts/pokeapi.mjs (PokéAPI) : ne pas modifier à la main. */\nexport const LEGENDAIRES: readonly number[] = ${JSON.stringify(list(1))};\nexport const FABULEUX: readonly number[] = ${JSON.stringify(list(2))};\n/** Jeux proposés (groupes de versions PokéAPI), comme \`pokemon_game_allowed\` dans la base. */\nexport const JEUX_POKEMON: readonly number[] = ${JSON.stringify(GAMES.map((g) => g.id))};\n`,
);
console.log(`${especes.length} espèces, ${jeux.length} jeux, ${list(1).length} légendaires, ${list(2).length} fabuleux`);
