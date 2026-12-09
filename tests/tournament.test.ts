/** Tournoi : le classement obtenu est exact, avec peu de duels, et on peut annuler. */
import { describe, expect, it } from 'vitest';
import { answer, estimatedMatches, nextStep, pairKey, roundName, sameParticipants, startTournament, undo, type TournamentState } from '../src/domain/tournament';

/** Joue tout le tournoi avec des préférences cachées (score plus haut = préféré). */
function play(state: TournamentState, score: (id: number) => number, k = 10) {
  let s = state;
  const rounds: string[] = [];
  for (let guard = 0; guard < 10_000; guard += 1) {
    const step = nextStep(s, k);
    if (step.kind === 'done') return { ranking: step.ranking, matches: s.history.length, rounds, state: s };
    rounds.push(step.round);
    s = answer(s, step.a, step.b, score(step.a) >= score(step.b) ? step.a : step.b);
  }
  throw new Error('tournoi sans fin');
}

const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2 ** 31;
  return seed / 2 ** 31;
};

describe('classement', () => {
  for (const n of [1, 2, 3, 5, 10, 11, 16, 23, 40]) {
    it(`${n} personnages : Top ${Math.min(10, n)} exact, au plus ${estimatedMatches(n)} duels`, () => {
      const ids = Array.from({ length: n }, (_, i) => 100 + i);
      const score = (id: number) => (id * 7919) % 101; // préférences arbitraires mais fixes
      const { ranking, matches } = play(startTournament(ids, seeded(n)), score);
      const expected = [...ids].sort((a, b) => score(b) - score(a)).slice(0, 10);
      expect(ranking).toEqual(expected);
      expect(matches).toBeLessThanOrEqual(estimatedMatches(n));
      if (n >= 2) expect(matches).toBeGreaterThanOrEqual(n - 1);
    });
  }

  it('bien moins de duels que de comparer toutes les paires', () => {
    expect(estimatedMatches(40)).toBeLessThan((40 * 39) / 2 / 5);
  });
});

describe('déroulement', () => {
  it('premier tour en entier avant les quarts, puis les places suivantes', () => {
    const ids = Array.from({ length: 8 }, (_, i) => i + 1);
    const { rounds } = play(startTournament(ids, seeded(1)), (id) => id, 3);
    expect(rounds.slice(0, 4)).toEqual(['Quart de finale', 'Quart de finale', 'Quart de finale', 'Quart de finale']);
    expect(rounds.slice(4, 6)).toEqual(['Demi-finale', 'Demi-finale']);
    expect(rounds[6]).toBe('Finale');
    expect(rounds.slice(7).every((r) => r === 'Pour la 2e place' || r === 'Pour la 3e place')).toBe(true);
    expect(roundName(16)).toBe('Huitième de finale');
  });

  it('annuler la dernière réponse redonne le même duel', () => {
    let s = startTournament([1, 2, 3, 4], seeded(3));
    const first = nextStep(s);
    if (first.kind !== 'match') throw new Error('match attendu');
    s = answer(s, first.a, first.b, first.a);
    expect(s.history).toEqual([pairKey(first.a, first.b)]);
    const back = undo(s);
    expect(nextStep(back)).toMatchObject({ kind: 'match', a: first.a, b: first.b });
    expect(undo(back)).toEqual(back);
  });

  it('réponse invalide ou déjà donnée : ignorée', () => {
    const s = startTournament([1, 2], seeded(5));
    expect(answer(s, 1, 2, 3)).toBe(s);
    const once = answer(s, 1, 2, 2);
    expect(answer(once, 2, 1, 1)).toBe(once);
    expect(nextStep(once)).toMatchObject({ kind: 'done', ranking: [2, 1] });
  });

  it('mêmes participants, quel que soit l’ordre', () => {
    const s = startTournament([3, 1, 2], seeded(7));
    expect(sameParticipants(s, [1, 2, 3])).toBe(true);
    expect(sameParticipants(s, [1, 2])).toBe(false);
    expect(startTournament([1, 1, 2]).ids).toHaveLength(2);
  });
});
