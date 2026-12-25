/**
 * Même partie jouée contre la base (supabase/schema.sql dans PGlite) et contre le mode démo :
 * les deux doivent appliquer exactement les mêmes règles et renvoyer les mêmes codes d'erreur.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { DEMO_MEMBERS, DemoBackend, memoryStore } from '../src/backend/demo';
import { GAME_IDS } from '../src/domain/games';
import type { TopSize } from '../src/types';
import { createDb, type TestDb } from './helpers/pg';

type Who = 'A' | 'B' | 'C';
const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/1.png';
const IMG = 'https://s4.anilist.co/file/anilistcdn/character/large/1.png';

interface Api {
  topSize(anime: number, size: number): Promise<unknown>;
  claim(anime: number, character: number, rank?: number | null): Promise<unknown>;
  release(character: number): Promise<unknown>;
  move(character: number, rank: number | null): Promise<unknown>;
  duel(opponent: Who, mine: number, theirs: number): Promise<string>;
  respond(duel: string, accept: boolean): Promise<unknown>;
  cancel(duel: string): Promise<unknown>;
  report(duel: string, winner: Who): Promise<unknown>;
  confirm(duel: string, agree: boolean): Promise<unknown>;
  ranking(key: string, ids: [number, 'ANIME' | 'MANGA'][]): Promise<unknown>;
  topChars(ids: number[], universe?: 'anime' | 'jeux' | 'pokemon'): Promise<unknown>;
  adminSort(target: Who, value: boolean): Promise<unknown>;
  adminCancel(duel: string): Promise<unknown>;
  setSource(source: string): Promise<unknown>;
  rename(target: Who, name: string): Promise<unknown>;
  deleteData(scope: string, universe: string, work: number | null, target: Who | null): Promise<Record<string, number>>;
}

interface Engine {
  as(who: Who): Api;
  /** Propriétaire, place et origine d'un personnage (null : libre). */
  claimOf(character: number): Promise<{ owner: Who; rank: number | null; via: string } | null>;
  duelStatus(id: string): Promise<{ status: string; game: string | null }>;
  topCharsOf(who: Who): Promise<number[]>;
  canSortOf(who: Who): Promise<boolean>;
  gamesSource(): Promise<string>;
  nameOf(who: Who): Promise<string>;
  close(): Promise<void>;
}

const media = (ids: [number, 'ANIME' | 'MANGA'][]) => ids.map(([id, type]) => ({ id, type, title: `Œuvre ${id}`, image: COVER }));

async function sqlEngine(): Promise<Engine> {
  const ids: Record<Who, string> = {
    A: '0a0a0a0a-0000-4000-8000-00000000000a',
    B: '0b0b0b0b-0000-4000-8000-00000000000b',
    C: '0c0c0c0c-0000-4000-8000-00000000000c',
  };
  const db: TestDb = await createDb([
    [ids.A, 'a@x.fr'],
    [ids.B, 'b@x.fr'],
    [ids.C, 'c@x.fr'],
  ]);
  // A est l'administrateur (nommé à la main dans la base, comme Abdel) ; Alex en mode démo.
  await db.pg.query('update public.profiles set is_admin = true where id = $1', [ids.A]);
  const whoOf = (id: string) => (Object.keys(ids) as Who[]).find((k) => ids[k] === id) as Who;
  return {
    as(who) {
      const u = ids[who];
      return {
        topSize: (anime, size) => db.rpc(u, 'set_top_size', [anime, `Anime ${anime}`, COVER, size]),
        claim: (anime, ch, rank = null) => db.rpc(u, 'claim_character', [anime, `Anime ${anime}`, COVER, ch, `Perso ${ch}`, IMG, rank]),
        release: (ch) => db.rpc(u, 'release_character', [ch]),
        move: (ch, rank) => db.rpc(u, 'move_character', [ch, rank]),
        duel: (opp, mine, theirs) => db.rpc<string>(u, 'create_duel', [ids[opp], mine, theirs]),
        respond: (d, ok) => db.rpc(u, 'respond_duel', [d, ok]),
        cancel: (d) => db.rpc(u, 'cancel_duel', [d]),
        report: (d, w) => db.rpc(u, 'report_duel', [d, ids[w]]),
        confirm: (d, ok) => db.rpc(u, 'confirm_duel', [d, ok]),
        ranking: (key, list) => db.rpc(u, 'set_ranking', [key, JSON.stringify(media(list))]),
        topChars: (ids, universe) => db.rpc(u, 'set_top_characters', universe ? [ids, universe] : [ids]),
        adminSort: (target, value) => db.rpc(u, 'admin_set_can_sort', [ids[target], value]),
        adminCancel: (d) => db.rpc(u, 'admin_cancel_duel', [d]),
        setSource: (source) => db.rpc(u, 'set_games_source', [source]),
        rename: (target, name) => db.rpc(u, 'admin_set_display_name', [ids[target], name]),
        deleteData: (scope, universe, work, target) => db.rpc<Record<string, number>>(u, 'admin_delete_data', [scope, universe, work, target ? ids[target] : null]),
      };
    },
    async canSortOf(who) {
      const { rows } = await db.as(ids.B, (tx) => tx.query<{ can_sort: boolean }>('select can_sort from public.profiles where id = $1', [ids[who]]));
      return rows[0].can_sort;
    },
    async nameOf(who) {
      const { rows } = await db.as(ids.B, (tx) => tx.query<{ display_name: string }>('select display_name from public.profiles where id = $1', [ids[who]]));
      return rows[0].display_name;
    },
    async gamesSource() {
      const { rows } = await db.as(ids.B, (tx) => tx.query<{ games_source: string }>('select games_source from public.settings'));
      return rows[0].games_source;
    },
    async topCharsOf(who) {
      const { rows } = await db.as(ids.B, (tx) => tx.query<{ character_id: number }>('select character_id from public.top_characters where user_id = $1 order by rank', [ids[who]]));
      return rows.map((r) => r.character_id);
    },
    async claimOf(ch) {
      const { rows } = await db.as(ids.A, (tx) => tx.query<{ owner_id: string; rank: number | null; acquired_via: string }>('select owner_id, rank, acquired_via from public.claims where character_id = $1', [ch]));
      return rows[0] ? { owner: whoOf(rows[0].owner_id), rank: rows[0].rank, via: rows[0].acquired_via } : null;
    },
    async duelStatus(id) {
      const { rows } = await db.as(ids.A, (tx) => tx.query<{ status: string; game: string | null }>('select status, game from public.duels where id = $1', [id]));
      return rows[0];
    },
    close: () => db.pg.close(),
  };
}

function demoEngine(): Engine {
  const backend = new DemoBackend(memoryStore());
  const people: Record<Who, (typeof DEMO_MEMBERS)[number]> = { A: DEMO_MEMBERS[0], B: DEMO_MEMBERS[1], C: DEMO_MEMBERS[2] };
  const whoOf = (id: string) => (Object.keys(people) as Who[]).find((k) => people[k].id === id) as Who;
  const anime = (id: number) => ({ id, type: 'ANIME' as const, title: `Anime ${id}`, image: COVER });
  const act = async <T>(who: Who, fn: () => Promise<T>) => {
    await backend.signIn(people[who].email);
    return fn();
  };
  return {
    as(who) {
      return {
        topSize: (a, size) => act(who, () => backend.setTopSize(anime(a), size as TopSize)),
        claim: (a, ch, rank = null) => act(who, () => backend.claimCharacter(anime(a), { id: ch, name: `Perso ${ch}`, image: IMG }, rank)),
        release: (ch) => act(who, () => backend.releaseCharacter(ch)),
        move: (ch, rank) => act(who, () => backend.moveCharacter(ch, rank)),
        duel: (opp, mine, theirs) => act(who, () => backend.createDuel({ opponentId: people[opp].id, myCharacterId: mine, theirCharacterId: theirs })),
        respond: (d, ok) => act(who, () => backend.respondDuel(d, ok)),
        cancel: (d) => act(who, () => backend.cancelDuel(d)),
        report: (d, w) => act(who, () => backend.reportDuel(d, people[w].id)),
        confirm: (d, ok) => act(who, () => backend.confirmDuel(d, ok)),
        ranking: (key, list) => act(who, () => backend.setRanking(key as never, media(list))),
        topChars: (ids, universe) => act(who, () => backend.setTopCharacters(ids, universe)),
        adminSort: (target, value) => act(who, () => backend.adminSetCanSort(people[target].id, value)),
        adminCancel: (d) => act(who, () => backend.adminCancelDuel(d)),
        setSource: (source) => act(who, () => backend.setGamesSource(source as 'wikidata')),
        rename: (target, name) => act(who, () => backend.adminSetDisplayName(people[target].id, name)),
        deleteData: (scope, universe, work, target) =>
          act(who, async () => ({ ...(await backend.adminDeleteData({ scope, universe, workId: work, userId: target ? people[target].id : undefined } as never)) })),
      };
    },
    async canSortOf(who) {
      return (await backend.listMembers()).find((m) => m.id === people[who].id)?.canSort ?? false;
    },
    async gamesSource() {
      return (await backend.settings())?.gamesSource ?? '';
    },
    async nameOf(who) {
      return (await backend.listMembers()).find((m) => m.id === people[who].id)?.displayName ?? '';
    },
    async topCharsOf(who) {
      return (await backend.topCharactersOf(people[who].id)).map((t) => t.characterId);
    },
    async claimOf(ch) {
      const [c] = await backend.claimsForCharacters([ch]);
      return c ? { owner: whoOf(c.ownerId), rank: c.rank, via: c.acquiredVia } : null;
    },
    async duelStatus(id) {
      const d = (await backend.listDuels()).find((x) => x.id === id);
      return { status: d?.status ?? '', game: d?.game ?? null };
    },
    close: async () => undefined,
  };
}

/** Comptes rendus par la suppression de tout Pokémon, comparés à la fin entre la base et la démo. */
const wiped: Record<string, Record<string, number>> = {};

for (const [name, make] of [
  ['base PostgreSQL', sqlEngine],
  ['mode démo', async () => demoEngine()],
] as const) {
  describe(`règles du jeu : ${name}`, () => {
    let e: Engine;
    afterAll(async () => e?.close());

    it('tops de personnages', async () => {
      e = await make();
      const A = e.as('A');
      const B = e.as('B');
      await expect(A.claim(100, 1001)).rejects.toThrow('top_absent');
      await expect(A.topSize(100, 6)).rejects.toThrow('rang_invalide');
      await expect(A.topSize(100, 0)).rejects.toThrow('rang_invalide');
      await A.topSize(100, 3);
      await A.claim(100, 1001);
      await A.claim(100, 1002);
      await A.claim(100, 1003, 3);
      await expect(A.claim(100, 1004)).rejects.toThrow('top_plein');
      await expect(A.claim(100, 1001)).rejects.toThrow('deja_a_vous');
      await B.topSize(100, 5);
      await expect(B.claim(100, 1001)).rejects.toThrow('deja_pris');
      await B.claim(100, 1005);
      await expect(B.claim(100, 1006, 1)).rejects.toThrow('rang_occupe');
      await expect(B.claim(100, 1006, 6)).rejects.toThrow('rang_invalide');
      expect(await e.claimOf(1005)).toEqual({ owner: 'B', rank: 1, via: 'choix' });

      await A.move(1003, 1);
      expect([(await e.claimOf(1001))?.rank, (await e.claimOf(1003))?.rank]).toEqual([3, 1]);
      await expect(A.move(1003, null)).rejects.toThrow('reserve_seulement_duel');
      await expect(B.move(1003, 2)).rejects.toThrow('pas_proprietaire');

      await A.topSize(100, 1);
      expect(await e.claimOf(1001)).toBeNull();
      expect(await e.claimOf(1003)).toEqual({ owner: 'A', rank: 1, via: 'choix' });
      await expect(B.release(1003)).rejects.toThrow('pas_proprietaire');

      // Version 7 : toute taille de 1 à 5 (top 2, top 4), le top grandit sans rien perdre.
      await A.topSize(110, 2);
      await A.claim(110, 1101);
      await A.claim(110, 1102);
      await expect(A.claim(110, 1103)).rejects.toThrow('top_plein');
      await A.topSize(110, 4);
      await A.claim(110, 1103);
      await expect(A.claim(110, 1104, 5)).rejects.toThrow('rang_invalide');
      expect([(await e.claimOf(1101))?.rank, (await e.claimOf(1102))?.rank, (await e.claimOf(1103))?.rank]).toEqual([1, 2, 3]);
    });

    it('duel complet : le gagnant prend le personnage du perdant', async () => {
      const A = e.as('A');
      const B = e.as('B');
      const C = e.as('C');
      await expect(A.duel('A', 1003, 1005)).rejects.toThrow('adversaire_invalide');
      await expect(A.duel('B', 1005, 1003)).rejects.toThrow('pas_proprietaire');
      await expect(A.duel('C', 1003, 1005)).rejects.toThrow('etat_invalide');
      const d = await A.duel('B', 1003, 1005);
      await expect(A.release(1003)).rejects.toThrow('en_jeu');
      await expect(B.duel('A', 1005, 1003)).rejects.toThrow('en_jeu');
      await expect(A.respond(d, true)).rejects.toThrow('action_interdite');
      await expect(C.cancel(d)).rejects.toThrow('action_interdite');
      await B.respond(d, true);
      const s = await e.duelStatus(d);
      expect(s.status).toBe('en_cours');
      expect(GAME_IDS).toContain(s.game);
      await expect(B.respond(d, true)).rejects.toThrow('etat_invalide');
      await expect(A.report(d, 'C')).rejects.toThrow('gagnant_invalide');
      await A.report(d, 'A');
      await expect(A.confirm(d, true)).rejects.toThrow('action_interdite');
      await B.confirm(d, false); // contesté : on rejoue
      expect((await e.duelStatus(d)).status).toBe('en_cours');
      await B.report(d, 'A');
      await A.confirm(d, true);
      expect((await e.duelStatus(d)).status).toBe('termine');
      // Top 1 de A déjà occupé : le personnage gagné va en réserve.
      expect(await e.claimOf(1005)).toEqual({ owner: 'A', rank: null, via: 'duel' });
      await expect(A.move(1005, 1)).rejects.toThrow('rang_occupe');
      await A.topSize(100, 3);
      await A.move(1005, 2);
      expect(await e.claimOf(1005)).toEqual({ owner: 'A', rank: 2, via: 'duel' });
      // Réduire le top : le personnage gagné en duel repasse en réserve au lieu d'être perdu.
      await A.topSize(100, 1);
      expect(await e.claimOf(1005)).toEqual({ owner: 'A', rank: null, via: 'duel' });
    });

    it('annuler, refuser', async () => {
      const A = e.as('A');
      const B = e.as('B');
      await B.claim(100, 1006);
      const d1 = await B.duel('A', 1006, 1003);
      await expect(A.cancel(d1)).rejects.toThrow('action_interdite');
      await B.cancel(d1);
      expect((await e.duelStatus(d1)).status).toBe('annule');
      const d2 = await B.duel('A', 1006, 1003);
      await A.respond(d2, false);
      expect((await e.duelStatus(d2)).status).toBe('refuse');
      await B.release(1006);
    });

    it('Top 10 personnages : seulement les siens, sans doublon, 10 au plus', async () => {
      const A = e.as('A');
      // A possède 1003 et 1005 (gagné en duel) ; 1006 n'est à personne.
      await A.topChars([1005, 1003]);
      expect(await e.topCharsOf('A')).toEqual([1005, 1003]);
      await expect(A.topChars([1003, 1006])).rejects.toThrow('pas_proprietaire');
      await expect(A.topChars([1003, 1003])).rejects.toThrow('doublon');
      await expect(A.topChars(Array.from({ length: 11 }, (_, i) => 2000 + i))).rejects.toThrow('trop_d_elements');
      expect(await e.topCharsOf('A')).toEqual([1005, 1003]); // inchangé après les refus
      await A.topChars([1003]);
      expect(await e.topCharsOf('A')).toEqual([1003]);
    });

    it('listes Top 10', async () => {
      const A = e.as('A');
      await A.ranking('anime', [
        [1, 'ANIME'],
        [2, 'ANIME'],
      ]);
      await expect(A.ranking('anime', [[3, 'MANGA']])).rejects.toThrow('type_invalide');
      await expect(A.ranking('all', [[1, 'ANIME'], [1, 'ANIME']])).rejects.toThrow('doublon');
      await expect(A.ranking('all', Array.from({ length: 11 }, (_, i) => [i + 1, 'ANIME'] as [number, 'ANIME']))).rejects.toThrow('trop_d_elements');
      await expect(A.ranking('genre:Inconnu', [])).rejects.toThrow('liste_invalide');
      await A.ranking('genre:Slice of Life', [[5, 'MANGA']]);
    });

    it('jeux vidéo et Pokémon : mêmes règles des deux côtés', async () => {
      const A = e.as('A');
      const B = e.as('B');
      const C = e.as('C');
      const JEU = 1_000_000_000;
      const PK = 2_000_000_000;
      const pk = (game: number, species: number) => PK + game * 10_000 + species;
      // Jeux vidéo : comme les anime ; un personnage d'anime ne va pas dans un jeu.
      await A.topSize(JEU + 50, 1);
      await A.claim(JEU + 50, JEU + 501);
      await expect(A.claim(JEU + 50, 501)).rejects.toThrow('donnees_invalides');
      // Pokémon : une équipe de 6, légendaires et fabuleux compris ; seulement dans les jeux proposés.
      await expect(A.topSize(PK + 7, 3)).rejects.toThrow('rang_invalide');
      await expect(A.topSize(PK + 1, 6)).rejects.toThrow('jeu_retire'); // Rouge et Bleu
      await A.topSize(PK + 7, 6);
      for (const s of [1, 4, 150, 151, 144, 25]) await A.claim(PK + 7, pk(7, s));
      expect(await e.claimOf(pk(7, 150))).toMatchObject({ owner: 'A', rank: 3 });
      await expect(A.claim(PK + 7, pk(7, 6))).rejects.toThrow('top_plein');
      await expect(A.move(pk(7, 150), 7)).rejects.toThrow('rang_invalide');
      await A.move(pk(7, 150), 1);
      expect(await e.claimOf(pk(7, 1))).toMatchObject({ owner: 'A', rank: 3 });
      await B.topSize(PK + 7, 6);
      await expect(B.claim(PK + 7, pk(7, 145), 7)).rejects.toThrow('place_pokemon');
      await B.claim(PK + 7, pk(7, 145));
      expect(await e.claimOf(pk(7, 145))).toMatchObject({ owner: 'B', rank: 1 });
      await expect(B.claim(PK + 7, pk(7, 25))).rejects.toThrow('deja_pris');
      await expect(B.claim(PK + 7, pk(10, 26))).rejects.toThrow('donnees_invalides');
      // Duel : un seul sujet ; le Pokémon gagné arrive dans le même jeu (équipe créée au besoin).
      await B.topSize(700, 1);
      await B.claim(700, 7001);
      await expect(A.duel('B', pk(7, 25), 7001)).rejects.toThrow('univers_different');
      await C.topSize(PK + 10, 6);
      await C.claim(PK + 10, pk(10, 245));
      const d = await C.duel('A', pk(10, 245), pk(7, 150));
      await A.respond(d, true);
      await C.report(d, 'C');
      await A.confirm(d, true);
      expect(await e.claimOf(pk(7, 150))).toEqual({ owner: 'C', rank: 1, via: 'duel' });
      // Un Top 10 de tous les temps par sujet.
      const before = await e.topCharsOf('A');
      await A.topChars([pk(7, 25), pk(7, 1)], 'pokemon');
      await A.topChars([JEU + 501], 'jeux');
      await expect(A.topChars([pk(7, 25), JEU + 501], 'pokemon')).rejects.toThrow('donnees_invalides');
      expect(new Set(await e.topCharsOf('A'))).toEqual(new Set([...before, pk(7, 25), pk(7, 1), JEU + 501]));
      // Listes Top 10 : jeux, jeux Pokémon.
      await expect(A.ranking('anime', [[JEU + 50, 'JEU' as never]])).rejects.toThrow('type_invalide');
    });

    it('administrateur : droit de trier, duel bloqué, source des jeux', async () => {
      const A = e.as('A');
      const B = e.as('B');
      const C = e.as('C');
      // Droit de choisir l'ordre : seul l'administrateur le donne ou le retire.
      await expect(B.adminSort('B', true)).rejects.toThrow('reserve_admin');
      await A.adminSort('B', true);
      expect(await e.canSortOf('B')).toBe(true);
      await A.adminSort('B', false);
      expect(await e.canSortOf('B')).toBe(false);
      // Duel bloqué entre deux autres membres : l'administrateur l'annule, chacun garde son perso.
      await B.topSize(801, 1);
      await B.claim(801, 8011);
      await C.topSize(802, 1);
      await C.claim(802, 8021);
      const d = await B.duel('C', 8011, 8021);
      await C.respond(d, true);
      await expect(A.cancel(d)).rejects.toThrow('action_interdite');
      await expect(C.adminCancel(d)).rejects.toThrow('reserve_admin');
      await A.adminCancel(d);
      expect((await e.duelStatus(d)).status).toBe('annule');
      expect(await e.claimOf(8011)).toMatchObject({ owner: 'B' });
      expect(await e.claimOf(8021)).toMatchObject({ owner: 'C' });
      await expect(A.adminCancel(d)).rejects.toThrow('etat_invalide');
      // Source des jeux vidéo, pour toute la famille.
      expect(await e.gamesSource()).toBe('wikidata');
      await expect(B.setSource('igdb')).rejects.toThrow('reserve_admin');
      await expect(A.setSource('autre')).rejects.toThrow('donnees_invalides');
      await A.setSource('igdb');
      expect(await e.gamesSource()).toBe('igdb');
      await A.setSource('wikidata');
    });

    it('administrateur : pseudo d’un membre, suppression des données', async () => {
      const A = e.as('A');
      const B = e.as('B');
      const C = e.as('C');
      await expect(B.rename('C', 'Chef')).rejects.toThrow('reserve_admin');
      await expect(A.rename('C', '   ')).rejects.toThrow('nom_invalide');
      await A.rename('C', ' Robin ');
      expect(await e.nameOf('C')).toBe('Robin');

      // Une œuvre d'un membre : son top et ses personnages ; le duel qui en mettait un en jeu est annulé.
      await B.topSize(901, 3);
      await B.claim(901, 9011);
      await B.claim(901, 9012);
      await C.topSize(901, 1);
      await C.claim(901, 9013);
      await C.topSize(902, 1);
      await C.claim(902, 9021);
      const d = await B.duel('C', 9012, 9021);
      await expect(B.deleteData('oeuvre', 'anime', 901, 'B')).rejects.toThrow('reserve_admin');
      await expect(A.deleteData('oeuvre', 'pokemon', 901, null)).rejects.toThrow('donnees_invalides');
      await expect(A.deleteData('jeux_retires', 'anime', null, null)).rejects.toThrow('donnees_invalides');
      await expect(A.deleteData('sujet', 'films', null, null)).rejects.toThrow('donnees_invalides');
      expect(await A.deleteData('oeuvre', 'anime', 901, 'B')).toEqual({ tops: 1, personnages: 2, top10: 0, classements: 0, liste: 0, duels: 1 });
      expect(await e.claimOf(9011)).toBeNull();
      expect(await e.claimOf(9013)).toMatchObject({ owner: 'C' });
      expect((await e.duelStatus(d)).status).toBe('annule');
      await B.claim(901, 9011).catch(() => undefined); // plus de top : refusé des deux côtés
      expect(await e.claimOf(9011)).toBeNull();

      // Tout Pokémon, toute la famille : plus aucun Pokémon, ni dans les Top 10 ; les anime restent.
      wiped[name] = await A.deleteData('sujet', 'pokemon', null, null);
      expect(wiped[name].personnages).toBeGreaterThan(0);
      expect(await e.claimOf(2_000_070_150)).toBeNull(); // Mewtwo (Rouge Feu)
      expect((await e.topCharsOf('A')).filter((id) => id >= 2_000_000_000)).toEqual([]);
      expect(await e.claimOf(9021)).toMatchObject({ owner: 'C' });
    });
  });
}

describe('suppression : mêmes comptes rendus', () => {
  it('la base et la démo suppriment autant de données', () => {
    expect(wiped['mode démo']).toEqual(wiped['base PostgreSQL']);
  });
});
