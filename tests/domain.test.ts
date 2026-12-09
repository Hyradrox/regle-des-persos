/** Règles partagées : roue des jeux, tops, listes, duels. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_IDS, GAMES, gameAtRotation, slicePath, wheelRotation } from '../src/domain/games';
import { GENRES, genreLabel } from '../src/domain/genres';
import { duelActions, ERROR_MESSAGES, errorMessage, firstFreeRank, GameError, lockedCharacters, memberColor, move, rankingAccepts, rankingKeyValid, rankingLabel, shrinkEffect, statusLabel } from '../src/domain/rules';
import type { Duel } from '../src/types';

describe('roue des jeux', () => {
  it('cinq jeux : Smash, FIFA, combat anime, Mario Kart, Wii Sports', () => {
    expect(GAME_IDS).toEqual(['smash', 'fifa', 'combat_anime', 'mario_kart', 'wii_sports']);
    expect(new Set(GAMES.map((g) => g.color)).size).toBe(5);
  });

  it('la roue s’arrête sur le jeu tiré, après plusieurs tours', () => {
    for (const id of GAME_IDS) {
      const r = wheelRotation(id);
      expect(r).toBeGreaterThanOrEqual(5 * 360);
      expect(gameAtRotation(r)).toBe(id);
      expect(gameAtRotation(wheelRotation(id, 9))).toBe(id);
    }
    expect(() => wheelRotation('tetris' as never)).toThrow();
  });

  it('parts de la roue', () => {
    expect(slicePath(100, 100, 90, 0, 72)).toMatch(/^M 100 100 L 100\.00 10\.00 A 90 90 0 0 1 /);
  });
});

describe('tops et listes', () => {
  it('première place libre', () => {
    expect(firstFreeRank([1, 3], 3)).toBe(2);
    expect(firstFreeRank([1, 2, 3], 3)).toBeNull();
    expect(firstFreeRank([null], 1)).toBe(1);
  });

  it('réduire un top : libérés ou en réserve', () => {
    expect(
      shrinkEffect(
        [
          { characterId: 1, rank: 1, acquiredVia: 'choix' },
          { characterId: 2, rank: 2, acquiredVia: 'choix' },
          { characterId: 3, rank: 3, acquiredVia: 'duel' },
          { characterId: 4, rank: null, acquiredVia: 'duel' },
        ],
        1,
      ),
    ).toEqual({ release: [2], reserve: [3] });
  });

  it('déplacer dans une liste', () => {
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
  });

  it('listes Top 10 : clés, libellés, types acceptés', () => {
    expect(rankingKeyValid('anime')).toBe(true);
    expect(rankingKeyValid('genre:Slice of Life')).toBe(true);
    expect(rankingKeyValid('genre:Hentai')).toBe(false);
    expect(rankingKeyValid('films')).toBe(false);
    expect(rankingLabel('genre:Sci-Fi')).toBe('Top 10 Science-fiction');
    expect(rankingAccepts('manga', 'ANIME')).toBe(false);
    expect(rankingAccepts('genre:Action', 'MANGA')).toBe(true);
    expect(statusLabel('termine', 'MANGA')).toBe('Lu');
    expect(statusLabel('a_voir', 'ANIME')).toBe('À voir');
    expect(GENRES.some((g) => g.id === 'Hentai')).toBe(false);
    expect(genreLabel('Slice of Life')).toBe('Tranche de vie');
  });
});

describe('duels', () => {
  const base: Duel = {
    id: 'd',
    challengerId: 'a',
    opponentId: 'b',
    challengerCharacter: { id: 1, name: 'X', image: '' },
    opponentCharacter: { id: 2, name: 'Y', image: '' },
    status: 'propose',
    game: null,
    reportedBy: null,
    reportedWinner: null,
    winnerId: null,
    createdAt: '',
    updatedAt: '',
  };

  it('qui peut faire quoi', () => {
    expect(duelActions(base, 'b')).toEqual(['accepter', 'refuser']);
    expect(duelActions(base, 'a')).toEqual(['annuler']);
    expect(duelActions(base, 'c')).toEqual([]);
    expect(duelActions({ ...base, status: 'en_cours' }, 'a')).toEqual(['declarer']);
    expect(duelActions({ ...base, status: 'a_confirmer', reportedBy: 'a' }, 'a')).toEqual([]);
    expect(duelActions({ ...base, status: 'a_confirmer', reportedBy: 'a' }, 'b')).toEqual(['confirmer', 'contester']);
    expect(duelActions({ ...base, status: 'termine' }, 'a')).toEqual([]);
  });

  it('personnages bloqués par les duels en cours seulement', () => {
    expect([...lockedCharacters([base, { ...base, status: 'termine', challengerCharacter: { id: 3, name: '', image: '' } }])].sort()).toEqual([1, 2]);
  });
});

describe('divers', () => {
  it('messages d’erreur en français', () => {
    expect(errorMessage(new GameError('deja_pris'))).toMatch(/déjà choisi/);
    expect(errorMessage(new Error('en_jeu'))).toMatch(/duel en cours/);
    expect(errorMessage({ message: 'duplicate key value violates unique constraint' })).toMatch(/déjà choisi/);
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/Internet/);
    expect(errorMessage('???')).toMatch(/erreur est survenue/);
  });

  it('couleur stable par membre', () => {
    expect(memberColor('abc')).toBe(memberColor('abc'));
  });
});

describe('codes d’erreur', () => {
  it('chaque code levé par la base ou le mode démo a un message en français', () => {
    const sql = readFileSync('supabase/schema.sql', 'utf8');
    const demo = readFileSync('src/backend/demo.ts', 'utf8');
    const codes = new Set([...sql.matchAll(/raise exception '(\w+)'/g), ...demo.matchAll(/new GameError\('(\w+)'\)/g)].map((m) => m[1]));
    expect(codes.size).toBeGreaterThan(15);
    for (const c of codes) expect(ERROR_MESSAGES[c], c).toBeTruthy();
  });
});
