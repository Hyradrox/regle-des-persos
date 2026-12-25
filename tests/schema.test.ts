/**
 * supabase/schema.sql exécuté dans un vrai PostgreSQL (PGlite), avec les rôles et auth.uid() de
 * Supabase reproduits. On joue de vraies parties : règles du jeu, sécurité, droits.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_IDS } from '../src/domain/games';
import { GENRES } from '../src/domain/genres';
import { createDb, type TestDb } from './helpers/pg';

const A = '0a0a0a0a-0000-4000-8000-00000000000a';
const B = '0b0b0b0b-0000-4000-8000-00000000000b';
const C = '0c0c0c0c-0000-4000-8000-00000000000c';
const IMG = 'https://s4.anilist.co/file/anilistcdn/character/large/1.png';
const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/1.png';
let db: TestDb;

beforeAll(async () => {
  db = await createDb([[A, 'alex@famille.fr']]);
  // Comptes créés après le script : le déclencheur doit leur créer un profil.
  await db.addUser(B, 'sam@famille.fr');
  await db.addUser(C, 'robin@famille.fr');
}, 60_000);

afterAll(async () => {
  await db?.pg.close();
});

/** Exécute `fn` comme l'API de Supabase pour cet utilisateur (null : visiteur non connecté). */
const as: TestDb['as'] = (sub, fn) => db.as(sub, fn);
/** Appel d'une fonction comme /rest/v1/rpc/<nom>. */
const rpc: TestDb['rpc'] = (sub, fn, args) => db.rpc(sub, fn, args);

const topSize = (sub: string, anime: number, size: number) => rpc(sub, 'set_top_size', [anime, `Anime ${anime}`, COVER, size]);
const claim = (sub: string, anime: number, character: number, rank: number | null = null) =>
  rpc<number>(sub, 'claim_character', [anime, `Anime ${anime}`, COVER, character, `Perso ${character}`, IMG, rank]);
const owners = async () => {
  const { rows } = await as(A, (tx) => tx.query<{ character_id: number; owner_id: string; rank: number | null; acquired_via: string }>('select character_id, owner_id, rank, acquired_via from public.claims order by character_id'));
  return rows;
};

describe('comptes et profils', () => {
  it('un profil est créé pour chaque compte, pseudo provisoire tiré de l’e-mail', async () => {
    const { rows } = await as(A, (tx) => tx.query<{ display_name: string }>('select display_name from public.profiles order by display_name'));
    expect(rows.map((r) => r.display_name)).toEqual(['alex', 'robin', 'sam']);
  });

  it('chacun modifie son pseudo, pas celui des autres', async () => {
    await as(A, (tx) => tx.query(`update public.profiles set display_name = 'Alex' where id = $1`, [A]));
    const other = await as(A, (tx) => tx.query(`update public.profiles set display_name = 'Pirate' where id = $1`, [B]));
    expect(other.affectedRows ?? 0).toBe(0);
    await expect(as(A, (tx) => tx.query(`update public.profiles set id = $1 where id = $2`, [C, A]))).rejects.toThrow(/permission denied/);
    await expect(as(A, (tx) => tx.query(`update public.profiles set avatar_url = 'https://pistage.example/x.png' where id = $1`, [A]))).rejects.toThrow(/check constraint/);
  });

  it('le droit de choisir l’ordre des anime : non par défaut, impossible à s’accorder soi-même', async () => {
    const { rows } = await as(A, (tx) => tx.query<{ can_sort: boolean }>('select can_sort from public.profiles'));
    expect(rows.map((r) => r.can_sort)).toEqual([false, false, false]);
    await expect(as(A, (tx) => tx.query(`update public.profiles set can_sort = true where id = $1`, [A]))).rejects.toThrow(/permission denied/);
  });

  it('chacun personnalise son profil (cadrage, bannière, menu), dans les limites, pas celui des autres', async () => {
    const IMG = 'https://s4.anilist.co/file/anilistcdn/character/large/b1.png';
    await as(A, (tx) =>
      tx.query(`update public.profiles set avatar_x = 30, avatar_y = 40, avatar_zoom = 180, banner_url = $2, banner_y = 70, menu_images = $3::jsonb where id = $1`, [A, IMG, JSON.stringify({ defile: IMG, tops: IMG })]),
    );
    const { rows } = await as(A, (tx) => tx.query<{ avatar_zoom: number; banner_y: number; menu_images: unknown }>('select avatar_zoom, banner_y, menu_images from public.profiles where id = $1', [A]));
    expect(rows[0]).toMatchObject({ avatar_zoom: 180, banner_y: 70, menu_images: { defile: IMG, tops: IMG } });
    const other = await as(A, (tx) => tx.query(`update public.profiles set banner_url = $2 where id = $1`, [B, IMG]));
    expect(other.affectedRows ?? 0).toBe(0);
    const refused: [string, unknown[]][] = [
      ['update public.profiles set avatar_zoom = 400 where id = $1', [A]],
      ['update public.profiles set avatar_x = -1 where id = $1', [A]],
      ['update public.profiles set banner_url = $2 where id = $1', [A, 'https://pistage.example/x.png']],
      ['update public.profiles set menu_images = $2::jsonb where id = $1', [A, JSON.stringify({ defile: 'https://pistage.example/x.png' })]],
      ['update public.profiles set menu_images = $2::jsonb where id = $1', [A, JSON.stringify({ 'Pas-Une-Section': IMG })]],
      ['update public.profiles set menu_images = $2::jsonb where id = $1', [A, JSON.stringify([IMG])]],
    ];
    for (const [sql, params] of refused) await expect(as(A, (tx) => tx.query(sql, params))).rejects.toThrow(/check constraint/);
  });

  it('thème (image AniList) et bannière tirée d’une scène d’épisode (Crunchyroll) ; aucune autre adresse', async () => {
    const SCENE = 'https://img1.ak.crunchyroll.com/i/spire1-tmb/abc_full.jpg';
    await as(A, (tx) => tx.query(`update public.profiles set theme_url = $2, banner_url = $3 where id = $1`, [A, 'https://s4.anilist.co/file/anilistcdn/character/large/b1.png', SCENE]));
    const { rows } = await as(A, (tx) => tx.query<{ banner_url: string }>('select banner_url from public.profiles where id = $1', [A]));
    expect(rows[0].banner_url).toBe(SCENE);
    await expect(as(A, (tx) => tx.query(`update public.profiles set theme_url = $2 where id = $1`, [A, SCENE]))).rejects.toThrow(/check constraint/);
    await as(A, (tx) => tx.query(`update public.profiles set theme_bg_url = $2, theme_level = 2 where id = $1`, [A, 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21.jpg']));
    await expect(as(A, (tx) => tx.query(`update public.profiles set theme_level = 3 where id = $1`, [A]))).rejects.toThrow(/check constraint/);
    await expect(as(A, (tx) => tx.query(`update public.profiles set theme_bg_url = $2 where id = $1`, [A, SCENE]))).rejects.toThrow(/check constraint/);
    await expect(as(A, (tx) => tx.query(`update public.profiles set banner_url = $2 where id = $1`, [A, 'https://img1.ak.crunchyroll.com.pirate.example/x.jpg']))).rejects.toThrow(/check constraint/);
  });

  it('un visiteur non connecté n’a accès à rien', async () => {
    for (const t of ['profiles', 'anime_tops', 'claims', 'rankings', 'library', 'duels', 'top_characters']) {
      await expect(as(null, (tx) => tx.query(`select * from public.${t}`))).rejects.toThrow(/permission denied/);
    }
    await expect(rpc(null, 'set_top_size', [1, 'x', COVER, 3])).rejects.toThrow(/permission denied/);
  });

  it('les personnages et les duels ne s’écrivent que par les fonctions', async () => {
    await expect(as(A, (tx) => tx.query(`insert into public.claims (character_id, character_name, character_image, owner_id, anime_id, anime_title, anime_image, rank) values (999, 'x', $1, $2, 1, 'x', $3, 1)`, [IMG, A, COVER]))).rejects.toThrow(/permission denied/);
    await expect(as(A, (tx) => tx.query(`update public.claims set owner_id = $1`, [A]))).rejects.toThrow(/permission denied/);
    await expect(as(A, (tx) => tx.query(`delete from public.duels`))).rejects.toThrow(/permission denied/);
  });
});

describe('tops de personnages : un personnage, un seul propriétaire', () => {
  it('il faut d’abord choisir la taille du top, de 1 à 5', async () => {
    await expect(claim(A, 100, 1001)).rejects.toThrow('top_absent');
    await expect(topSize(A, 100, 0)).rejects.toThrow('rang_invalide');
    await expect(topSize(A, 100, 6)).rejects.toThrow('rang_invalide');
  });

  it('top 2 et top 4 (version 7) : le top grandit sans rien perdre', async () => {
    await topSize(C, 150, 2);
    expect(await claim(C, 150, 1501)).toBe(1);
    expect(await claim(C, 150, 1502)).toBe(2);
    await expect(claim(C, 150, 1503)).rejects.toThrow('top_plein');
    await topSize(C, 150, 4);
    expect(await claim(C, 150, 1503)).toBe(3);
    await expect(claim(C, 150, 1504, 5)).rejects.toThrow('rang_invalide');
    expect(await claim(C, 150, 1504)).toBe(4);
  });

  it('top 3 : trois places, attribuées dans l’ordre, puis complet', async () => {
    await topSize(A, 100, 3);
    expect(await claim(A, 100, 1001)).toBe(1);
    expect(await claim(A, 100, 1002)).toBe(2);
    expect(await claim(A, 100, 1003, 3)).toBe(3);
    await expect(claim(A, 100, 1004)).rejects.toThrow('top_plein');
    await expect(claim(A, 100, 1001)).rejects.toThrow('deja_a_vous');
  });

  it('un personnage déjà choisi ne peut pas être pris par un autre', async () => {
    await topSize(B, 100, 5);
    await expect(claim(B, 100, 1001)).rejects.toThrow('deja_pris');
    expect(await claim(B, 100, 1005)).toBe(1);
    // Même personnage vu depuis un autre anime (suite, film…) : toujours pris.
    await topSize(B, 200, 1);
    await expect(claim(B, 200, 1002)).rejects.toThrow('deja_pris');
  });

  it('place prise, place hors du top, données invalides', async () => {
    await expect(claim(B, 100, 1006, 1)).rejects.toThrow('rang_occupe');
    await expect(claim(B, 100, 1006, 6)).rejects.toThrow('rang_invalide');
    await expect(rpc(B, 'claim_character', [100, 'x', COVER, 1007, 'x', 'https://pistage.example/x.png', null])).rejects.toThrow('donnees_invalides');
  });

  it('échanger deux places', async () => {
    await rpc(A, 'move_character', [1003, 1]);
    const rows = await owners();
    expect(rows.filter((r) => r.owner_id === A).map((r) => [r.character_id, r.rank])).toEqual([
      [1001, 3],
      [1002, 2],
      [1003, 1],
    ]);
    await expect(rpc(A, 'move_character', [1003, null])).rejects.toThrow('reserve_seulement_duel');
    await expect(rpc(B, 'move_character', [1003, 2])).rejects.toThrow('pas_proprietaire');
  });

  it('réduire son top libère les personnages en trop', async () => {
    await topSize(A, 100, 1);
    expect((await owners()).filter((r) => r.owner_id === A).map((r) => r.character_id)).toEqual([1003]);
    expect(await claim(B, 100, 1001)).toBe(2); // redevenu libre
  });

  it('rendre un personnage : seulement le sien', async () => {
    await expect(rpc(B, 'release_character', [1003])).rejects.toThrow('pas_proprietaire');
    await rpc(B, 'release_character', [1001]);
    expect((await owners()).some((r) => r.character_id === 1001)).toBe(false);
  });
});

describe('listes Top 10', () => {
  const media = (id: number, type = 'ANIME') => ({ id, type, title: `Œuvre ${id}`, image: COVER });

  it('enregistre l’ordre, remplace la liste', async () => {
    await rpc(A, 'set_ranking', ['anime', JSON.stringify([media(1), media(2), media(3)])]);
    await rpc(A, 'set_ranking', ['anime', JSON.stringify([media(3), media(1)])]);
    const { rows } = await as(B, (tx) => tx.query<{ media_id: number; rank: number }>(`select media_id, rank from public.rankings where user_id = $1 and list_key = 'anime' order by rank`, [A]));
    expect(rows).toEqual([
      { media_id: 3, rank: 1 },
      { media_id: 1, rank: 2 },
    ]);
  });

  it('refuse plus de 10 œuvres, les doublons, le mauvais type, une liste inconnue', async () => {
    await expect(rpc(A, 'set_ranking', ['all', JSON.stringify(Array.from({ length: 11 }, (_, i) => media(i + 1)))])).rejects.toThrow('trop_d_elements');
    await expect(rpc(A, 'set_ranking', ['all', JSON.stringify([media(1), media(1)])])).rejects.toThrow('doublon');
    await expect(rpc(A, 'set_ranking', ['anime', JSON.stringify([media(5, 'MANGA')])])).rejects.toThrow('type_invalide');
    await expect(rpc(A, 'set_ranking', ['genre:Inconnu', JSON.stringify([])])).rejects.toThrow('liste_invalide');
    await rpc(A, 'set_ranking', ['genre:Slice of Life', JSON.stringify([media(7), media(8, 'MANGA')])]);
    await rpc(A, 'set_ranking', ['all', JSON.stringify([media(1), media(9, 'MANGA')])]);
  });

  it('les genres de la base sont exactement ceux de l’application', () => {
    const sql = readFileSync('supabase/schema.sql', 'utf8');
    const lists = [...sql.matchAll(/\^genre:\(([^)]+)\)\$/g)].map((m) => m[1].split('|').sort());
    expect(lists).toHaveLength(3); // création de la table, mise à jour de la contrainte, fonction set_ranking
    for (const l of lists) expect(l).toEqual(GENRES.map((g) => g.id).sort());
  });
});

describe('liste vu / lu', () => {
  it('chacun gère la sienne, toute la famille peut la lire', async () => {
    await as(A, (tx) => tx.query(`insert into public.library (media_id, media_type, title, image, status, score) values (1, 'ANIME', 'Œuvre 1', $1, 'termine', 9)`, [COVER]));
    await as(A, (tx) => tx.query(`update public.library set status = 'en_cours' where media_id = 1`));
    await expect(as(A, (tx) => tx.query(`insert into public.library (user_id, media_id, media_type, title, image, status) values ($1, 2, 'ANIME', 'x', $2, 'termine')`, [B, COVER]))).rejects.toThrow(/row-level security/);
    const changed = await as(B, (tx) => tx.query(`update public.library set status = 'abandonne' where user_id = $1`, [A]));
    expect(changed.affectedRows ?? 0).toBe(0);
    const { rows } = await as(B, (tx) => tx.query<{ status: string }>(`select status from public.library where user_id = $1`, [A]));
    expect(rows).toEqual([{ status: 'en_cours' }]);
    await expect(as(A, (tx) => tx.query(`insert into public.library (media_id, media_type, title, image, status, score) values (3, 'ANIME', 'x', $1, 'termine', 11)`, [COVER]))).rejects.toThrow(/check constraint/);
  });
});

describe('duels : les deux misent, le gagnant prend', () => {
  let duel = '';

  it('préparation : A a le 3001, B a le 3002 (anime 300)', async () => {
    await topSize(A, 300, 3);
    await topSize(B, 300, 3);
    await claim(A, 300, 3001);
    await claim(B, 300, 3002);
  });

  it('on ne peut miser que son personnage, contre celui de l’adversaire', async () => {
    await expect(rpc(A, 'create_duel', [A, 3001, 3002])).rejects.toThrow('adversaire_invalide');
    await expect(rpc(A, 'create_duel', [B, 3002, 3001])).rejects.toThrow('pas_proprietaire');
    await expect(rpc(A, 'create_duel', [C, 3001, 3002])).rejects.toThrow('etat_invalide');
    duel = await rpc<string>(A, 'create_duel', [B, 3001, 3002]);
    expect(duel).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('les personnages en jeu sont bloqués', async () => {
    await expect(rpc(A, 'release_character', [3001])).rejects.toThrow('en_jeu');
    await expect(rpc(B, 'create_duel', [A, 3002, 3001])).rejects.toThrow('en_jeu');
    await rpc(A, 'set_top_size', [300, 'Anime 300', COVER, 1]); // 3001 est n°1 : rien n'est retiré
    // B met 3002 à la 3e place puis veut réduire son top à 1 : refusé, 3002 est en jeu.
    await rpc(B, 'move_character', [3002, 3]);
    await expect(rpc(B, 'set_top_size', [300, 'Anime 300', COVER, 1])).rejects.toThrow('en_jeu');
  });

  it('seul l’adversaire accepte ; la base tire le jeu au sort', async () => {
    await expect(rpc(A, 'respond_duel', [duel, true])).rejects.toThrow('action_interdite');
    await expect(rpc(C, 'respond_duel', [duel, true])).rejects.toThrow('action_interdite');
    const game = await rpc<string>(B, 'respond_duel', [duel, true]);
    expect(GAME_IDS).toContain(game);
    await expect(rpc(B, 'respond_duel', [duel, true])).rejects.toThrow('etat_invalide');
  });

  it('le résultat déclaré par l’un doit être confirmé par l’autre ; contester fait rejouer', async () => {
    await expect(rpc(A, 'report_duel', [duel, C])).rejects.toThrow('gagnant_invalide');
    await rpc(A, 'report_duel', [duel, A]);
    await expect(rpc(A, 'confirm_duel', [duel, true])).rejects.toThrow('action_interdite');
    await rpc(B, 'confirm_duel', [duel, false]);
    const { rows } = await as(C, (tx) => tx.query<{ status: string }>('select status from public.duels where id = $1', [duel]));
    expect(rows[0].status).toBe('en_cours');
  });

  it('confirmé : le personnage du perdant passe au gagnant, dans une place libre', async () => {
    await rpc(B, 'report_duel', [duel, A]); // B reconnaît sa défaite…
    await rpc(A, 'confirm_duel', [duel, true]); // …et A confirme
    const rows = await owners();
    const won = rows.find((r) => r.character_id === 3002);
    expect(won).toMatchObject({ owner_id: A, acquired_via: 'duel' });
    // A avait réduit son top à 1 (occupé par 3001) : le gain va en réserve.
    expect(won?.rank).toBeNull();
    const { rows: d } = await as(A, (tx) => tx.query<{ status: string; winner_id: string }>('select status, winner_id from public.duels where id = $1', [duel]));
    expect(d[0]).toEqual({ status: 'termine', winner_id: A });
    // Plus bloqué : A peut le placer dans son top agrandi, ou le remettre en réserve.
    await topSize(A, 300, 3);
    await rpc(A, 'move_character', [3002, 2]);
    await rpc(A, 'move_character', [3002, null]);
    await rpc(A, 'move_character', [3002, 3]);
  });

  it('annuler (lanceur) et refuser (adversaire) libèrent les personnages', async () => {
    await topSize(C, 300, 1);
    await claim(C, 300, 3003);
    const d1 = await rpc<string>(C, 'create_duel', [A, 3003, 3001]);
    await expect(rpc(A, 'cancel_duel', [d1])).rejects.toThrow('action_interdite');
    await rpc(C, 'cancel_duel', [d1]);
    const d2 = await rpc<string>(C, 'create_duel', [A, 3003, 3001]);
    await rpc(A, 'respond_duel', [d2, false]);
    await rpc(C, 'release_character', [3003]);
  });

  it('le tirage couvre les cinq jeux', async () => {
    await topSize(C, 400, 1);
    await topSize(B, 400, 1);
    await claim(C, 400, 4001);
    await claim(B, 400, 4002);
    const seen = new Set<string>();
    for (let i = 0; i < 60 && seen.size < 5; i += 1) {
      const d = await rpc<string>(C, 'create_duel', [B, 4001, 4002]);
      seen.add(await rpc<string>(B, 'respond_duel', [d, true]));
      await rpc(C, 'report_duel', [d, C]);
      await rpc(B, 'confirm_duel', [d, true]); // C gagne 4002 (en réserve : son top 1 est pris)
      await rpc(C, 'release_character', [4002]); // puis le rend
      await claim(B, 400, 4002); // et B le reprend
    }
    expect([...seen].sort()).toEqual([...GAME_IDS].sort());
  });
});

describe('jeux vidéo et Pokémon', () => {
  const JEU = 1_000_000_000;
  const PK = 2_000_000_000;
  const IGDB = 'https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg';
  const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png';
  /** Un Pokémon réservé dans un jeu : 2 000 000 000 + jeu × 10 000 + espèce. */
  const pk = (game: number, species: number) => PK + game * 10_000 + species;
  const team = (sub: string, game: number) => rpc(sub, 'set_top_size', [PK + game, `Pokémon jeu ${game}`, ART, 6]);
  const catchPk = (sub: string, game: number, species: number, rank: number | null = null) =>
    rpc<number>(sub, 'claim_character', [PK + game, `Pokémon jeu ${game}`, ART, pk(game, species), `Pokémon ${species}`, ART, rank]);

  it('jeux vidéo : top de 1 à 5 comme les anime, images IGDB ; un perso d’anime ne va pas dans un jeu', async () => {
    await rpc(A, 'set_top_size', [JEU + 7346, 'Zelda', IGDB, 3]);
    expect(await rpc(A, 'claim_character', [JEU + 7346, 'Zelda', IGDB, JEU + 1, 'Link', IGDB, null])).toBe(1);
    await expect(rpc(B, 'set_top_size', [JEU + 7346, 'Zelda', IGDB, 6])).rejects.toThrow('rang_invalide');
    await expect(rpc(A, 'claim_character', [JEU + 7346, 'Zelda', IGDB, 9001, 'x', IMG, null])).rejects.toThrow('donnees_invalides');
    await rpc(B, 'set_top_size', [JEU + 7346, 'Zelda', IGDB, 1]);
    await expect(rpc(B, 'claim_character', [JEU + 7346, 'Zelda', IGDB, JEU + 1, 'Link', IGDB, null])).rejects.toThrow('deja_pris');
  });

  it('jeux Wikidata : images de Wikipédia et de Commons acceptées, pas les autres adresses de Wikimedia', async () => {
    const WD = 1_500_000_000;
    const COVER = 'https://upload.wikimedia.org/wikipedia/en/c/c6/The_Legend_of_Zelda_Breath_of_the_Wild.jpg';
    const THUMB = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/Minecraft_%28Full_frame%29.png/500px-Minecraft_%28Full_frame%29.png';
    await rpc(C, 'set_top_size', [WD + 17185964, 'Zelda BotW', COVER, 3]);
    expect(await rpc(C, 'claim_character', [WD + 17185964, 'Zelda BotW', COVER, WD + 12000001, 'Link', THUMB, null])).toBe(1);
    for (const bad of ['https://upload.wikimedia.org/math/x.png', 'https://upload.wikimedia.org/wikipedia/../x.png', 'https://thumb.wikimedia.org.pirate.example/wikipedia/x.png']) {
      await expect(rpc(C, 'set_top_size', [WD + 49740, 'Minecraft', bad, 3])).rejects.toThrow('donnees_invalides');
    }
  });

  it('portraits des wikis de fans (Fandom) acceptés, pas les sites qui leur ressemblent', async () => {
    const WD = 1_500_000_000;
    const COVER = 'https://upload.wikimedia.org/wikipedia/en/c/c6/The_Legend_of_Zelda_Breath_of_the_Wild.jpg';
    const GANON = 'https://static.wikia.nocookie.net/zelda_gamepedia_en/images/a/ab/Ganon.png/revision/latest/scale-to-width-down/400?cb=20240101';
    await rpc(C, 'set_top_size', [WD + 4267401, 'The Witcher 3', COVER, 3]);
    expect(await rpc(C, 'claim_character', [WD + 4267401, 'The Witcher 3', COVER, WD + 12000003, 'Ganon', GANON, null])).toBe(1);
    for (const bad of ['https://static.wikia.nocookie.net.pirate.example/x.png', 'https://pirate.example/static.wikia.nocookie.net/x.png', 'https://static.wikia.nocookie.net/../x.png']) {
      await expect(rpc(C, 'claim_character', [WD + 4267401, 'The Witcher 3', COVER, WD + 12000004, 'Autre', bad, null])).rejects.toThrow('donnees_invalides');
    }
  });

  it('Pokémon : une équipe de 6, légendaires et fabuleux compris, autant qu’on veut', async () => {
    await expect(rpc(A, 'set_top_size', [PK + 7, 'Rouge Feu', ART, 3])).rejects.toThrow('rang_invalide');
    await team(A, 7);
    // Bulbizarre, Salamèche, Mewtwo (légendaire), Mew (fabuleux), Artikodin (légendaire), Pikachu.
    for (const [i, s] of [1, 4, 150, 151, 144, 25].entries()) expect(await catchPk(A, 7, s)).toBe(i + 1);
    await expect(catchPk(A, 7, 145)).rejects.toThrow('top_plein');
  });

  it('les anciens jeux sont retirés : ni nouvelle équipe, ni nouveau Pokémon', async () => {
    await expect(team(B, 1)).rejects.toThrow('jeu_retire'); // Rouge et Bleu
    await expect(team(B, 19)).rejects.toThrow('jeu_retire'); // Let's Go
    await expect(catchPk(B, 1, 25)).rejects.toThrow('jeu_retire');
  });

  it('un Pokémon est pris une fois par jeu, mais reste libre dans les autres jeux', async () => {
    await team(B, 7);
    await expect(catchPk(B, 7, 25)).rejects.toThrow('deja_pris');
    await team(B, 10);
    expect(await catchPk(B, 10, 25)).toBe(1);
  });

  it('places vérifiées : de 1 à 6 seulement, Pokémon du même jeu', async () => {
    await expect(catchPk(B, 10, 249, 7)).rejects.toThrow('place_pokemon'); // plus de place « légendaire »
    await expect(catchPk(B, 10, 251, 8)).rejects.toThrow('place_pokemon'); // ni « fabuleux »
    expect(await catchPk(B, 10, 249, 3)).toBe(3); // Lugia, en place 3
    await expect(rpc(B, 'claim_character', [PK + 10, 'HeartGold', ART, pk(7, 26), 'Raichu', ART, null])).rejects.toThrow('donnees_invalides');
  });

  it('dans l’équipe, on échange les places, légendaires compris', async () => {
    await rpc(A, 'move_character', [pk(7, 25), 1]);
    const ranks = Object.fromEntries((await owners()).filter((o) => o.character_id >= pk(7, 0) && o.character_id < pk(8, 0) && o.owner_id === A).map((o) => [o.character_id - pk(7, 0), o.rank]));
    expect(ranks).toEqual({ 25: 1, 4: 2, 150: 3, 151: 4, 144: 5, 1: 6 });
    await expect(rpc(A, 'move_character', [pk(7, 150), 7])).rejects.toThrow('rang_invalide');
  });

  it('duel Pokémon : le gagnant reçoit le Pokémon dans le même jeu (son équipe créée au besoin)', async () => {
    await team(C, 10);
    expect(await catchPk(C, 10, 245)).toBe(1); // Suicune
    const d = await rpc<string>(C, 'create_duel', [A, pk(10, 245), pk(7, 151)]);
    await rpc(A, 'respond_duel', [d, true]);
    await rpc(C, 'report_duel', [d, C]);
    await rpc(A, 'confirm_duel', [d, true]);
    const mew = (await owners()).find((o) => o.character_id === pk(7, 151));
    expect(mew).toMatchObject({ owner_id: C, rank: 1, acquired_via: 'duel' });
    const { rows } = await as(C, (tx) => tx.query<{ size: number }>(`select size from public.anime_tops where user_id = $1 and anime_id = $2`, [C, PK + 7]));
    expect(rows).toEqual([{ size: 6 }]);
  });

  it('un Pokémon d’un jeu retiré ne se met plus en jeu, mais se relâche', async () => {
    // Une équipe d'avant (version 5) dans Rouge et Bleu.
    await db.pg.query(`insert into public.anime_tops (user_id, anime_id, anime_title, anime_image, size) values ($1, $2, 'Rouge et Bleu', $3, 6)`, [B, PK + 1, ART]);
    await db.pg.query(`insert into public.claims (character_id, character_name, character_image, owner_id, anime_id, anime_title, anime_image, rank) values ($1, 'Pikachu', $2, $3, $4, 'Rouge et Bleu', $2, 1)`, [pk(1, 25), ART, B, PK + 1]);
    await expect(rpc(A, 'create_duel', [B, pk(7, 4), pk(1, 25)])).rejects.toThrow('jeu_retire');
    await expect(catchPk(B, 1, 26)).rejects.toThrow('jeu_retire');
    await rpc(B, 'release_character', [pk(1, 25)]);
    expect((await owners()).find((o) => o.character_id === pk(1, 25))).toBeUndefined();
  });

  it('on ne mise pas un Pokémon contre un personnage d’un autre sujet', async () => {
    await topSize(B, 500, 1);
    await claim(B, 500, 5001);
    await expect(rpc(A, 'create_duel', [B, pk(7, 25), 5001])).rejects.toThrow('univers_different');
  });

  it('Top 10 de tous les temps : un par sujet, sans mélange', async () => {
    await rpc(A, 'set_top_characters', [[pk(7, 25), pk(7, 1)], 'pokemon']);
    await rpc(A, 'set_top_characters', [[JEU + 1], 'jeux']);
    await rpc(A, 'set_top_characters', [[pk(7, 4)], 'pokemon']);
    const { rows } = await as(B, (tx) => tx.query<{ universe: string; character_id: number }>(`select universe, character_id from public.top_characters where user_id = $1 order by universe, rank`, [A]));
    expect(rows).toEqual([
      { universe: 'jeux', character_id: JEU + 1 },
      { universe: 'pokemon', character_id: pk(7, 4) },
    ]);
    await expect(rpc(A, 'set_top_characters', [[pk(7, 25), JEU + 1], 'pokemon'])).rejects.toThrow('donnees_invalides');
  });

  it('listes Top 10 : jeux, jeux Pokémon ; une liste d’anime refuse un jeu ; ma liste accepte les jeux', async () => {
    await rpc(A, 'set_ranking', ['jeux', JSON.stringify([{ id: JEU + 7346, type: 'JEU', title: 'Zelda', image: IGDB }])]);
    await rpc(A, 'set_ranking', ['pokemon', JSON.stringify([{ id: PK + 7, type: 'POKEJEU', title: 'Pokémon Rouge Feu et Vert Feuille', image: ART }])]);
    await expect(rpc(A, 'set_ranking', ['anime', JSON.stringify([{ id: JEU + 7346, type: 'JEU', title: 'Zelda', image: IGDB }])])).rejects.toThrow('type_invalide');
    await expect(rpc(A, 'set_ranking', ['all', JSON.stringify([{ id: JEU + 7346, type: 'JEU', title: 'Zelda', image: IGDB }])])).rejects.toThrow('type_invalide');
    await as(A, (tx) => tx.query(`insert into public.library (media_id, media_type, title, image, status) values ($1, 'JEU', 'Zelda', $2, 'termine'), ($3, 'POKEJEU', 'Pokémon Rouge Feu et Vert Feuille', $4, 'en_cours')`, [JEU + 7346, IGDB, PK + 7, ART]));
  });

  it('images : AniList, IGDB et PokéAPI seulement, sans détour', async () => {
    await expect(rpc(C, 'set_top_size', [PK + 15, 'x', 'https://raw.githubusercontent.com/PokeAPI/sprites/../../pirate/depot/x.png', 6])).rejects.toThrow('donnees_invalides');
    await expect(rpc(C, 'set_top_size', [PK + 15, 'x', 'https://raw.githubusercontent.com/pirate/depot/x.png', 6])).rejects.toThrow('donnees_invalides');
    await expect(rpc(C, 'set_top_size', [JEU + 5, 'x', 'https://images.igdb.com.pirate.example/x.jpg', 1])).rejects.toThrow('donnees_invalides');
  });
});

describe('administrateur : droit de trier, duel bloqué, source des jeux', () => {
  const isAdmin = async (id: string) => (await db.pg.query<{ is_admin: boolean }>('select is_admin from public.profiles where id = $1', [id])).rows[0].is_admin;

  it('personne n’est administrateur au départ, et personne ne peut se nommer lui-même', async () => {
    expect(await isAdmin(A)).toBe(false);
    await expect(as(A, (tx) => tx.query('update public.profiles set is_admin = true where id = $1', [A]))).rejects.toThrow(/permission denied/);
    await expect(rpc(A, 'admin_set_can_sort', [B, true])).rejects.toThrow('reserve_admin');
    await expect(rpc(A, 'set_games_source', ['igdb'])).rejects.toThrow('reserve_admin');
    await expect(rpc(null, 'admin_set_can_sort', [B, true])).rejects.toThrow();
  });

  it('nommé en SQL (propriétaire du projet), il accorde et retire le droit de trier', async () => {
    await db.pg.query('update public.profiles set is_admin = true where id = $1', [A]);
    await rpc(A, 'admin_set_can_sort', [B, true]);
    const canSort = async () => (await db.pg.query<{ can_sort: boolean }>('select can_sort from public.profiles where id = $1', [B])).rows[0].can_sort;
    expect(await canSort()).toBe(true);
    await rpc(A, 'admin_set_can_sort', [B, false]);
    expect(await canSort()).toBe(false);
    await expect(rpc(A, 'admin_set_can_sort', ['00000000-0000-4000-8000-000000000000', true])).rejects.toThrow('membre_introuvable');
    // Toujours pas de raccourci pour les autres.
    await expect(rpc(B, 'admin_set_can_sort', [B, true])).rejects.toThrow('reserve_admin');
  });

  it('il annule un duel bloqué : les personnages sont libérés, personne ne gagne', async () => {
    await topSize(B, 9100, 1);
    await claim(B, 9100, 9101);
    await topSize(C, 9200, 1);
    await claim(C, 9200, 9201);
    const duel = await rpc<string>(B, 'create_duel', [C, 9101, 9201]);
    await rpc(C, 'respond_duel', [duel, true]);
    await rpc(B, 'report_duel', [duel, B]);
    // C ne confirme jamais : le duel reste « à confirmer ».
    await expect(rpc(B, 'admin_cancel_duel', [duel])).rejects.toThrow('reserve_admin');
    await rpc(A, 'admin_cancel_duel', [duel]);
    const { rows } = await db.pg.query<{ status: string; winner_id: string | null }>('select status, winner_id from public.duels where id = $1', [duel]);
    expect(rows[0]).toEqual({ status: 'annule', winner_id: null });
    expect((await owners()).find((o) => o.character_id === 9201)?.owner_id).toBe(C);
    // Les personnages ne sont plus bloqués : C peut les remettre en jeu.
    expect(await rpc<string>(C, 'create_duel', [B, 9201, 9101])).toBeTruthy();
    await expect(rpc(A, 'admin_cancel_duel', [duel])).rejects.toThrow('etat_invalide');
  });

  it('il choisit la source des jeux vidéo pour toute la famille ; tout le monde la lit', async () => {
    const read = async (sub: string) => (await as(sub, (tx) => tx.query<{ games_source: string }>('select games_source from public.settings'))).rows;
    expect(await read(B)).toEqual([{ games_source: 'wikidata' }]);
    await rpc(A, 'set_games_source', ['igdb']);
    expect(await read(C)).toEqual([{ games_source: 'igdb' }]);
    await expect(rpc(A, 'set_games_source', ['rawg'])).rejects.toThrow('donnees_invalides');
    await expect(as(B, (tx) => tx.query(`update public.settings set games_source = 'wikidata'`))).rejects.toThrow(/permission denied/);
    await expect(as(null, (tx) => tx.query('select * from public.settings'))).rejects.toThrow(/permission denied/);
    await rpc(A, 'set_games_source', ['wikidata']);
  });
});
