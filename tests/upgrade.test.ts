/**
 * Mise à jour d'une base qui a déjà servi : relancer supabase/schema.sql sur la version d'avant les
 * sujets (tests/fixtures/schema-2026-12-11.sql, celle de la base de la famille le 12/12/2026),
 * avec des données, doit passer sans erreur, garder les données et ouvrir jeux vidéo et Pokémon.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../src/domain/rules';
import { createDb, type TestDb } from './helpers/pg';

const A = 'a1a1a1a1-0000-4000-8000-00000000000a';
const B = 'b2b2b2b2-0000-4000-8000-00000000000b';
const IMG = 'https://s4.anilist.co/file/anilistcdn/character/large/b40-x.png';
const WIKI = 'https://upload.wikimedia.org/wikipedia/en/c/c6/The_Legend_of_Zelda_Breath_of_the_Wild.jpg';
const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png';
const WD = 1_500_000_000;
const PK = 2_000_000_000;

let db: TestDb;

beforeAll(async () => {
  db = await createDb(
    [
      [A, 'a@example.org'],
      [B, 'b@example.org'],
    ],
    {
      oldSchema: readFileSync('tests/fixtures/schema-2026-12-11.sql', 'utf8'),
      // Ce qu'une famille a déjà fait avec l'ancienne version.
      seed: async ({ rpc, as }) => {
        await rpc(A, 'set_top_size', [813, 'Dragon Ball Z', IMG, 3]);
        await rpc(A, 'claim_character', [813, 'Dragon Ball Z', IMG, 246, 'Goku', IMG, null]);
        await rpc(A, 'claim_character', [813, 'Dragon Ball Z', IMG, 913, 'Vegeta', IMG, null]);
        await rpc(B, 'set_top_size', [21, 'One Piece', IMG, 1]);
        await rpc(B, 'claim_character', [21, 'One Piece', IMG, 40, 'Luffy', IMG, null]);
        for (const key of ['anime', 'all', 'genre:Action']) await rpc(A, 'set_ranking', [key, JSON.stringify([{ id: 813, type: 'ANIME', title: 'Dragon Ball Z', image: IMG }])]);
        await rpc(A, 'set_ranking', ['manga', JSON.stringify([{ id: 30002, type: 'MANGA', title: 'Dragon Ball', image: IMG }])]);
        await as(A, (tx) => tx.query(`insert into public.library (media_id, media_type, title, image, status) values (813, 'ANIME', 'Dragon Ball Z', $1, 'termine')`, [IMG]));
        await rpc(A, 'set_top_characters', [[246, 913]]);
        await rpc(A, 'create_duel', [B, 246, 40]);
        await as(A, (tx) => tx.query(`update public.profiles set display_name = 'Abdel', avatar_url = $1, theme_url = $1, theme_level = 2 where id = $2`, [IMG, A]));
      },
    },
  );
});

describe('mise à jour depuis la version d’avant les sujets', () => {
  it('les données sont gardées', async () => {
    const count = async (t: string) => Number((await db.pg.query<{ n: number }>(`select count(*)::int as n from public.${t}`)).rows[0].n);
    expect(await count('claims')).toBe(3);
    expect(await count('anime_tops')).toBe(2);
    expect(await count('rankings')).toBe(4);
    expect(await count('library')).toBe(1);
    expect(await count('duels')).toBe(1);
    const top = await db.pg.query<{ character_id: number; universe: string }>('select character_id, universe from public.top_characters order by rank');
    expect(top.rows).toEqual([
      { character_id: 246, universe: 'anime' },
      { character_id: 913, universe: 'anime' },
    ]);
    const me = await db.pg.query<{ display_name: string; avatar_url: string; theme_level: number }>('select display_name, avatar_url, theme_level from public.profiles where id = $1', [A]);
    expect(me.rows[0]).toEqual({ display_name: 'Abdel', avatar_url: IMG, theme_level: 2 });
  });

  it('avatar : l’ancienne version n’acceptait qu’AniList ; maintenant aussi Pokémon et wikis de fans, jamais un autre site', async () => {
    const fandom = 'https://static.wikia.nocookie.net/rezero/images/0/0b/Emilia.png/revision/latest/scale-to-width-down/600?cb=20240101';
    for (const url of [ART, fandom, WIKI]) {
      await db.as(B, (tx) => tx.query('update public.profiles set avatar_url = $1 where id = $2', [url, B]));
      const { rows } = await db.pg.query<{ avatar_url: string }>('select avatar_url from public.profiles where id = $1', [B]);
      expect(rows[0]?.avatar_url).toBe(url);
    }
    await expect(db.as(B, (tx) => tx.query(`update public.profiles set avatar_url = 'https://pistage.example/x.png' where id = $1`, [B]))).rejects.toThrow(/check constraint/);
  });

  it('tops de 1 à 5 : l’ancienne version n’acceptait que 1, 3 ou 5', async () => {
    await db.rpc(B, 'set_top_size', [700, 'Anime 700', IMG, 2]);
    await db.rpc(B, 'set_top_size', [701, 'Anime 701', IMG, 4]);
    const { rows } = await db.pg.query<{ size: number }>('select size from public.anime_tops where user_id = $1 and anime_id in (700, 701) order by anime_id', [B]);
    expect(rows.map((r) => r.size)).toEqual([2, 4]);
    await expect(db.rpc(B, 'set_top_size', [702, 'Anime 702', IMG, 6])).rejects.toThrow('rang_invalide');
  });

  it('jeux vidéo : top 3 avec une image de Wikipédia', async () => {
    await db.rpc(A, 'set_top_size', [WD + 17185964, 'Zelda BotW', WIKI, 3]);
    expect(await db.rpc(A, 'claim_character', [WD + 17185964, 'Zelda BotW', WIKI, WD + 12000001, 'Link', WIKI, null])).toBe(1);
  });

  it('Pokémon : équipe de 6, légendaires compris', async () => {
    await db.rpc(B, 'set_top_size', [PK + 7, 'Pokémon Rouge Feu et Vert Feuille', ART, 6]);
    expect(await db.rpc(B, 'claim_character', [PK + 7, 'Pokémon Rouge Feu et Vert Feuille', ART, PK + 70_000 + 25, 'Pikachu', ART, null])).toBe(1);
    expect(await db.rpc(B, 'claim_character', [PK + 7, 'Pokémon Rouge Feu et Vert Feuille', ART, PK + 70_000 + 150, 'Mewtwo', ART, null])).toBe(2);
  });

  it('Top 10 de tous les temps par sujet', async () => {
    await db.rpc(A, 'set_top_characters', [[WD + 12000001], 'jeux']);
    await db.rpc(A, 'set_top_characters', [[913, 246], 'anime']);
    const top = await db.pg.query<{ character_id: number; universe: string; rank: number }>('select character_id, universe, rank from public.top_characters where user_id = $1 order by universe, rank', [A]);
    expect(top.rows).toEqual([
      { character_id: 913, universe: 'anime', rank: 1 },
      { character_id: 246, universe: 'anime', rank: 2 },
      { character_id: WD + 12000001, universe: 'jeux', rank: 1 },
    ]);
  });
});

describe('version du schéma', () => {
  it('celle du script est celle qu’attend le site ; seuls les membres connectés la lisent', async () => {
    expect(await db.rpc(A, 'schema_version', [])).toBe(SCHEMA_VERSION);
    await expect(db.rpc(null, 'schema_version', [])).rejects.toThrow();
  });

  it('l’ancienne version n’avait pas cette fonction (le site affiche alors « base pas à jour »)', () => {
    expect(readFileSync('tests/fixtures/schema-2026-12-11.sql', 'utf8')).not.toContain('schema_version');
  });
});
