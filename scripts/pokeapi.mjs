/**
 * Régénère les données Pokémon depuis PokéAPI (https://pokeapi.co, GraphQL) :
 *   - src/pokemon/data.json : espèces (nom français, génération, légendaire ou fabuleux) et jeux
 *     (nom français, génération, Pokédex du jeu) ;
 *   - supabase/schema.sql : listes des légendaires et des fabuleux (entre les marqueurs POKEMON).
 * Usage : node scripts/pokeapi.mjs (à relancer quand un nouveau jeu sort).
 * PokéAPI demande de garder ses données en cache plutôt que de les redemander sans cesse : d'où ce
 * fichier, régénéré à la main, au lieu d'appels à chaque visite.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const API = 'https://graphql.pokeapi.co/v1beta2';

/** Jeux retenus (groupes de versions PokéAPI), avec l'année de sortie en France et les mascottes. */
const GAMES = [
  { id: 1, annee: 1999, mascottes: [6, 9] },
  { id: 2, annee: 2000, mascottes: [25] },
  { id: 3, annee: 2001, mascottes: [250, 249] },
  { id: 4, annee: 2001, mascottes: [245] },
  { id: 5, annee: 2003, mascottes: [383, 382] },
  { id: 7, annee: 2004, mascottes: [6, 3] },
  { id: 6, annee: 2005, mascottes: [384] },
  { id: 8, annee: 2008, mascottes: [483, 484] },
  { id: 9, annee: 2009, mascottes: [487] },
  { id: 10, annee: 2010, mascottes: [250, 249] },
  { id: 11, annee: 2011, mascottes: [643, 644] },
  { id: 14, annee: 2012, mascottes: [646] },
  { id: 15, annee: 2013, mascottes: [716, 717] },
  { id: 16, annee: 2014, mascottes: [383, 382] },
  { id: 17, annee: 2016, mascottes: [791, 792] },
  { id: 18, annee: 2017, mascottes: [800] },
  { id: 19, annee: 2018, mascottes: [25, 133] },
  { id: 20, annee: 2019, mascottes: [888, 889] },
  { id: 23, annee: 2021, mascottes: [483, 484] },
  { id: 24, annee: 2022, mascottes: [493] },
  { id: 25, annee: 2022, mascottes: [1007, 1008] },
  { id: 30, annee: 2025, mascottes: [718] },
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

// Listes SQL des légendaires et des fabuleux (vérifiées par la base pour les places 7 et 8).
const ids = (k) => especes.filter((e) => e[3] === k).map((e) => e[0]).join(', ');
const sql = readFileSync('supabase/schema.sql', 'utf8');
const block = `-- POKEMON:DEBUT (généré par scripts/pokeapi.mjs, ne pas modifier à la main)
create or replace function public.pokemon_kind(p_species integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_species = any (array[${ids(2)}]) then 'fabuleux'
    when p_species = any (array[${ids(1)}]) then 'legendaire'
    else 'normal'
  end
$$;
-- POKEMON:FIN`;
if (!sql.includes('-- POKEMON:DEBUT')) throw new Error('Marqueurs POKEMON absents de supabase/schema.sql');
writeFileSync('supabase/schema.sql', sql.replace(/-- POKEMON:DEBUT[\s\S]*?-- POKEMON:FIN/, () => block)); // fonction : « $$ » reste tel quel
// Mêmes listes pour l'application (petit module, chargé partout ; le reste des données est chargé à la demande).
const list = (k) => especes.filter((e) => e[3] === k).map((e) => e[0]);
writeFileSync(
  'src/pokemon/kinds.ts',
  `/** Généré par scripts/pokeapi.mjs (PokéAPI) : ne pas modifier à la main. */\nexport const LEGENDAIRES: readonly number[] = ${JSON.stringify(list(1))};\nexport const FABULEUX: readonly number[] = ${JSON.stringify(list(2))};\n`,
);
console.log(`${especes.length} espèces, ${jeux.length} jeux, ${ids(1).split(',').length} légendaires, ${ids(2).split(',').length} fabuleux`);
