/**
 * Mise à jour de la version 5 (base de la famille au 24/12/2026 : équipes Pokémon à 8 places,
 * tests/fixtures/schema-2026-12-24-v5.sql) vers la version 6 : l'équipe n'a plus que 6 places,
 * légendaires et fabuleux compris. Les Pokémon des anciennes places 7 et 8 entrent dans l'équipe
 * s'il reste de la place ; sinon, gagnés en duel, ils passent en réserve ; choisis, ils sont rendus
 * (un duel qui les mettait en jeu est annulé). Les jeux retirés gardent leurs données.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type TestDb } from './helpers/pg';

const A = 'a1a1a1a1-0000-4000-8000-00000000000a';
const B = 'b2b2b2b2-0000-4000-8000-00000000000b';
const C = 'c3c3c3c3-0000-4000-8000-00000000000c';
const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png';
const PK = 2_000_000_000;
const pk = (game: number, species: number) => PK + game * 10_000 + species;

let db: TestDb;
let duelC = '';

beforeAll(async () => {
  db = await createDb(
    [
      [A, 'a@example.org'],
      [B, 'b@example.org'],
      [C, 'c@example.org'],
    ],
    {
      oldSchema: readFileSync('tests/fixtures/schema-2026-12-24-v5.sql', 'utf8'),
      seed: async ({ rpc }) => {
        const team = (u: string, game: number) => rpc(u, 'set_top_size', [PK + game, `Jeu ${game}`, ART, 6]);
        const take = (u: string, game: number, species: number) => rpc(u, 'claim_character', [PK + game, `Jeu ${game}`, ART, pk(game, species), `Pokémon ${species}`, ART, null]);
        // A : équipe complète dans Rouge Feu (jeu 7), puis Mew en place 8 (choisi).
        await team(A, 7);
        for (const s of [1, 4, 7, 25, 133, 143]) await take(A, 7, s);
        await take(A, 7, 151);
        // B : deux Pokémon et Mewtwo (place 7) ; A le lui gagne en duel (place 7 chez A).
        await team(B, 7);
        for (const s of [16, 19, 150]) await take(B, 7, s);
        const d = await rpc<string>(A, 'create_duel', [B, pk(7, 1), pk(7, 150)]);
        await rpc(B, 'respond_duel', [d, true]);
        await rpc(A, 'report_duel', [d, A]);
        await rpc(B, 'confirm_duel', [d, true]);
        // Puis B reprend un légendaire (7) et un fabuleux (8).
        await take(B, 7, 144);
        await take(B, 7, 251);
        // C : équipe complète dans HeartGold (jeu 10), Lugia en place 7, mis en jeu dans un duel.
        await team(C, 10);
        for (const s of [152, 155, 158, 161, 163, 165]) await take(C, 10, s);
        await take(C, 10, 249);
        duelC = await rpc<string>(C, 'create_duel', [B, pk(10, 249), pk(7, 16)]);
        // B a aussi une équipe dans Rouge et Bleu (jeu 1), jeu retiré en version 6.
        await team(B, 1);
        await take(B, 1, 25);
      },
    },
  );
}, 60_000);

const claimOf = async (id: number) => (await db.pg.query<{ owner_id: string; rank: number | null; acquired_via: string }>('select owner_id, rank, acquired_via from public.claims where character_id = $1', [id])).rows[0] ?? null;

describe('mise à jour de la version 5 (équipes à 8 places) vers la version 6', () => {
  it('place libre dans l’équipe : le légendaire et le fabuleux y entrent', async () => {
    expect(await claimOf(pk(7, 144))).toEqual({ owner_id: B, rank: 3, acquired_via: 'choix' });
    expect(await claimOf(pk(7, 251))).toEqual({ owner_id: B, rank: 4, acquired_via: 'choix' });
  });

  it('équipe complète : gagné en duel, il passe en réserve ; choisi, il est rendu', async () => {
    expect(await claimOf(pk(7, 150))).toEqual({ owner_id: A, rank: null, acquired_via: 'duel' });
    expect(await claimOf(pk(7, 151))).toBeNull();
    expect(await claimOf(pk(7, 25))).toEqual({ owner_id: A, rank: 4, acquired_via: 'choix' });
  });

  it('un Pokémon rendu qui était en jeu : le duel est annulé, personne ne gagne', async () => {
    expect(await claimOf(pk(10, 249))).toBeNull();
    const { rows } = await db.pg.query<{ status: string }>('select status from public.duels where id = $1', [duelC]);
    expect(rows[0].status).toBe('annule');
    expect(await claimOf(pk(7, 16))).toMatchObject({ owner_id: B });
  });

  it('plus aucune place 7 ou 8 ; les jeux retirés gardent leurs données', async () => {
    const { rows } = await db.pg.query<{ n: number }>('select count(*)::int as n from public.claims where character_id >= $1 and rank > 6', [PK]);
    expect(rows[0].n).toBe(0);
    expect(await claimOf(pk(1, 25))).toEqual({ owner_id: B, rank: 1, acquired_via: 'choix' });
  });

  it('les nouvelles règles s’appliquent aussitôt', async () => {
    await expect(db.rpc(B, 'claim_character', [PK + 7, 'Jeu 7', ART, pk(7, 145), 'Électhor', ART, 7])).rejects.toThrow('place_pokemon');
    expect(await db.rpc(B, 'claim_character', [PK + 7, 'Jeu 7', ART, pk(7, 145), 'Électhor', ART, null])).toBe(5);
    await expect(db.rpc(B, 'set_top_size', [PK + 1, 'Jeu 1', ART, 6])).rejects.toThrow('jeu_retire');
    // A remet Mewtwo (réserve) dans son équipe à la place de Pikachu, rendu.
    await db.rpc(A, 'release_character', [pk(7, 25)]);
    await db.rpc(A, 'move_character', [pk(7, 150), 4]);
    expect(await claimOf(pk(7, 150))).toEqual({ owner_id: A, rank: 4, acquired_via: 'duel' });
  });

  it('version 7 : tops de 2 et de 4 personnages', async () => {
    const IMG = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx813.jpg';
    await db.rpc(C, 'set_top_size', [813, 'Dragon Ball Z', IMG, 2]);
    await db.rpc(C, 'set_top_size', [21, 'One Piece', IMG, 4]);
    const { rows } = await db.pg.query<{ size: number }>('select size from public.anime_tops where user_id = $1 and anime_id in (21, 813) order by anime_id', [C]);
    expect(rows.map((r) => r.size)).toEqual([4, 2]);
  });
});
