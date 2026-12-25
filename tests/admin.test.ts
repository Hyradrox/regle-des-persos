/**
 * Administration dans la base (PGlite) : comptes créés avec un pseudo, pseudo changé par
 * l'administrateur, vérification utilisée par la fonction « comptes », suppression des données.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type TestDb } from './helpers/pg';

const A = '0a0a0a0a-0000-4000-8000-00000000000a';
const B = '0b0b0b0b-0000-4000-8000-00000000000b';
const C = '0c0c0c0c-0000-4000-8000-00000000000c';
const IMG = 'https://s4.anilist.co/file/anilistcdn/character/large/1.png';
const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/1.png';
const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png';
const PK = 2_000_000_000;
const pk = (game: number, species: number) => PK + game * 10_000 + species;
let db: TestDb;

beforeAll(async () => {
  db = await createDb([[A, 'alex@famille.fr']]);
  await db.pg.query('update public.profiles set is_admin = true where id = $1', [A]);
  // Comptes créés par la page Administration : le pseudo choisi arrive dans les métadonnées.
  await db.addUser(B, 'sam@famille.fr', { display_name: '  Sam  ' });
  await db.addUser(C, 'robin@famille.fr', { display_name: 'x'.repeat(31) });
}, 60_000);

afterAll(async () => {
  await db?.pg.close();
});

const rpc: TestDb['rpc'] = (sub, fn, args) => db.rpc(sub, fn, args);
const count = async (sql: string, params: unknown[] = []) => Number((await db.pg.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0].n);
const anime = async (sub: string, id: number, size: number, ...chars: number[]) => {
  await rpc(sub, 'set_top_size', [id, `Anime ${id}`, COVER, size]);
  for (const c of chars) await rpc(sub, 'claim_character', [id, `Anime ${id}`, COVER, c, `Perso ${c}`, IMG, null]);
};
const team = async (sub: string, game: number, ...species: number[]) => {
  await rpc(sub, 'set_top_size', [PK + game, `Pokémon jeu ${game}`, ART, 6]);
  for (const s of species) await rpc(sub, 'claim_character', [PK + game, `Pokémon jeu ${game}`, ART, pk(game, s), `Pokémon ${s}`, ART, null]);
};

describe('comptes : pseudo et vérification', () => {
  it('le pseudo choisi à la création devient celui du profil (sinon : début de l’e-mail)', async () => {
    const { rows } = await db.pg.query<{ id: string; display_name: string }>('select id, display_name from public.profiles');
    const name = (id: string) => rows.find((r) => r.id === id)?.display_name;
    expect(name(A)).toBe('alex');
    expect(name(B)).toBe('Sam');
    expect(name(C)).toBe('robin'); // pseudo trop long : le pseudo provisoire
  });

  it('admin_check : l’identifiant de l’administrateur, sinon reserve_admin', async () => {
    expect(await rpc(A, 'admin_check', [])).toBe(A);
    await expect(rpc(B, 'admin_check', [])).rejects.toThrow('reserve_admin');
    await expect(rpc(null, 'admin_check', [])).rejects.toThrow(/permission denied/);
  });

  it('l’administrateur change le pseudo d’un membre ; personne d’autre', async () => {
    await rpc(A, 'admin_set_display_name', [C, ' Robin ']);
    expect((await db.pg.query<{ display_name: string }>('select display_name from public.profiles where id = $1', [C])).rows[0].display_name).toBe('Robin');
    await expect(rpc(A, 'admin_set_display_name', [C, '   '])).rejects.toThrow('nom_invalide');
    await expect(rpc(A, 'admin_set_display_name', [C, 'x'.repeat(31)])).rejects.toThrow('nom_invalide');
    await expect(rpc(A, 'admin_set_display_name', ['00000000-0000-4000-8000-000000000000', 'Zoé'])).rejects.toThrow('membre_introuvable');
    await expect(rpc(B, 'admin_set_display_name', [B, 'Chef'])).rejects.toThrow('reserve_admin');
  });

  it('un compte supprimé (fonction « comptes ») emporte son profil et ses données', async () => {
    const D = '0d0d0d0d-0000-4000-8000-00000000000d';
    await db.addUser(D, 'dom@famille.fr', { display_name: 'Dom' });
    await anime(D, 7000, 1, 7001);
    await db.pg.query('delete from auth.users where id = $1', [D]);
    expect(await count('public.profiles where id = $1', [D])).toBe(0);
    expect(await count('public.claims where character_id = 7001')).toBe(0);
  });
});

describe('suppression des données par l’administrateur', () => {
  it('réservée à l’administrateur, demandes vérifiées', async () => {
    await expect(rpc(B, 'admin_delete_data', ['sujet', 'pokemon', null, null])).rejects.toThrow('reserve_admin');
    const bad: unknown[][] = [
      ['tout', 'anime', null, null],
      ['sujet', 'films', null, null],
      ['oeuvre', 'anime', null, null],
      ['oeuvre', 'pokemon', 21, null], // un anime n'est pas un jeu Pokémon
      ['sujet', 'anime', 21, null],
      ['jeux_retires', 'anime', null, null],
    ];
    for (const args of bad) await expect(rpc(A, 'admin_delete_data', args)).rejects.toThrow('donnees_invalides');
    await expect(rpc(A, 'admin_delete_data', ['sujet', 'anime', null, '00000000-0000-4000-8000-000000000000'])).rejects.toThrow('membre_introuvable');
  });

  it('une œuvre d’un membre : son top et ses personnages ; le Top 10 de tous les temps se resserre', async () => {
    await anime(B, 21, 3, 101, 102);
    await anime(B, 22, 1, 201);
    await anime(C, 21, 1, 103);
    await rpc(B, 'set_top_characters', [[201, 101, 102], 'anime']);
    const out = await rpc<Record<string, number>>(A, 'admin_delete_data', ['oeuvre', 'anime', 21, B]);
    expect(out).toEqual({ tops: 1, personnages: 2, top10: 2, classements: 0, liste: 0, duels: 0 });
    expect(await count('public.anime_tops where anime_id = 21')).toBe(1); // celui de C reste
    expect(await count('public.claims where character_id = 103')).toBe(1);
    const { rows } = await db.pg.query<{ rank: number; character_id: number }>('select rank, character_id from public.top_characters where user_id = $1', [B]);
    expect(rows).toEqual([{ rank: 1, character_id: 201 }]);
    // B peut reprendre ses personnages.
    await anime(B, 21, 1, 101);
  });

  it('un duel en cours sur un personnage supprimé est annulé : l’autre garde le sien', async () => {
    await anime(C, 23, 1, 301);
    const duel = await rpc<string>(B, 'create_duel', [C, 201, 301]);
    await rpc(C, 'respond_duel', [duel, true]);
    const out = await rpc<Record<string, number>>(A, 'admin_delete_data', ['oeuvre', 'anime', 22, null]);
    expect(out).toMatchObject({ tops: 1, personnages: 1, duels: 1 });
    expect((await db.pg.query<{ status: string }>('select status from public.duels where id = $1', [duel])).rows[0].status).toBe('annule');
    expect(await count('public.claims where character_id = 301 and owner_id = $1', [C])).toBe(1);
    expect(await count('public.top_characters where user_id = $1', [B])).toBe(0);
  });

  it('les jeux Pokémon d’un membre, puis les jeux retirés, puis tout Pokémon pour toute la famille', async () => {
    await team(B, 7, 25, 150, 151);
    await team(B, 10, 249);
    await team(C, 10, 250);
    // Une équipe d'un ancien jeu (Pokémon Rouge et Bleu), gardée par la mise à jour.
    await db.pg.query(`insert into public.anime_tops (user_id, anime_id, anime_title, anime_image, size) values ($1, $2, 'Rouge et Bleu', $3, 6)`, [C, PK + 1, ART]);
    await db.pg.query(`insert into public.claims (character_id, character_name, character_image, owner_id, anime_id, anime_title, anime_image, rank) values ($1, 'Mew', $2, $3, $4, 'Rouge et Bleu', $2, 1)`, [pk(1, 151), ART, C, PK + 1]);
    await rpc(B, 'set_top_characters', [[pk(7, 150), pk(10, 249), pk(7, 25)], 'pokemon']);
    await rpc(B, 'set_ranking', ['pokemon', JSON.stringify([{ id: PK + 7, type: 'POKEJEU', title: 'Rouge Feu', image: ART }])]);
    await db.as(B, (tx) => tx.query(`insert into public.library (media_id, media_type, title, image, status) values ($1, 'POKEJEU', 'Rouge Feu', $2, 'termine')`, [PK + 7, ART]));

    // Le jeu 7 de B : son équipe ; Lugia (jeu 10) remonte en tête de son Top 10 Pokémon.
    expect(await rpc(A, 'admin_delete_data', ['oeuvre', 'pokemon', PK + 7, B])).toEqual({ tops: 1, personnages: 3, top10: 2, classements: 0, liste: 0, duels: 0 });
    expect((await db.pg.query<{ rank: number; character_id: number }>(`select rank, character_id from public.top_characters where user_id = $1 and universe = 'pokemon'`, [B])).rows).toEqual([{ rank: 1, character_id: pk(10, 249) }]);

    // Les jeux retirés : seulement l'équipe de Rouge et Bleu.
    expect(await rpc(A, 'admin_delete_data', ['jeux_retires', 'pokemon', null, null])).toMatchObject({ tops: 1, personnages: 1 });
    expect(await count('public.claims where anime_id = $1', [PK + 10])).toBe(2);

    // Tout Pokémon, toute la famille : équipes, Top 10, listes, liste « joué ». Les anime restent.
    const animeBefore = await count('public.claims where character_id < 1000000000');
    expect(await rpc(A, 'admin_delete_data', ['sujet', 'pokemon', null, null])).toEqual({ tops: 2, personnages: 2, top10: 1, classements: 1, liste: 1, duels: 0 });
    expect(await count('public.claims where character_id >= $1', [PK])).toBe(0);
    expect(await count('public.anime_tops where anime_id >= $1', [PK])).toBe(0);
    expect(await count(`public.rankings where list_key = 'pokemon'`)).toBe(0);
    expect(await count(`public.library where media_type = 'POKEJEU'`)).toBe(0);
    expect(await count('public.claims where character_id < 1000000000')).toBe(animeBefore);
  });

  it('tout un sujet pour un membre : ses données seulement ; pour toute la famille : l’historique des duels aussi', async () => {
    await rpc(C, 'set_ranking', ['anime', JSON.stringify([{ id: 21, type: 'ANIME', title: 'Anime 21', image: COVER }])]);
    await rpc(B, 'set_ranking', ['anime', JSON.stringify([{ id: 21, type: 'ANIME', title: 'Anime 21', image: COVER }])]);
    expect(await rpc(A, 'admin_delete_data', ['sujet', 'anime', null, C])).toMatchObject({ tops: 2, personnages: 2, classements: 1, duels: 0 });
    expect(await count('public.claims where owner_id = $1', [C])).toBe(0);
    expect(await count('public.claims where owner_id = $1', [B])).toBe(1);
    expect(await count('public.duels')).toBe(1); // l'historique du duel annulé reste
    expect(await rpc(A, 'admin_delete_data', ['sujet', 'anime', null, null])).toMatchObject({ tops: 1, personnages: 1, classements: 1, duels: 1 });
    expect(await count('public.duels')).toBe(0);
    expect(await count('public.profiles')).toBe(3); // les comptes restent
  });
});
