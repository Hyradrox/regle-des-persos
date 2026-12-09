/**
 * Tournoi pour classer ses personnages (Top 10 de tous les temps). Fonctions pures, testées dans
 * tests/tournament.test.ts.
 *
 * Principe (tri par tournoi) : un tableau à élimination directe désigne le n°1. On retire le
 * champion de sa case et on rejoue seulement les matchs de son parcours : le vainqueur est le n°2,
 * et ainsi de suite jusqu'au n°10. Chaque réponse est gardée : environ (n − 1) + 9 × log₂(n)
 * duels pour n personnages, au lieu de comparer toutes les paires.
 *
 * L'état ne contient que l'ordre de départ et les réponses : le match suivant se recalcule à
 * chaque fois, ce qui permet d'annuler, de reprendre plus tard et de tout vérifier.
 */

export interface TournamentState {
  /** Ordre des personnages dans le tableau (mélangé au départ). */
  ids: number[];
  /** Réponses : « a-b » (a < b) → identifiant du préféré. */
  answers: Record<string, number>;
  /** Clés des réponses dans l'ordre donné (pour annuler). */
  history: string[];
}

export type Step =
  | { kind: 'match'; a: number; b: number; place: number; round: string; done: number; total: number }
  | { kind: 'done'; ranking: number[]; done: number; total: number };

export const TOP_SIZE = 10;

export function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/** Mélange de Fisher-Yates (aléa injectable pour les tests). */
export function startTournament(ids: number[], random: () => number = Math.random): TournamentState {
  const order = [...new Set(ids)];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ids: order, answers: {}, history: [] };
}

/** Nombre de duels prévu (borne haute), pour la barre de progression. */
export function estimatedMatches(n: number, k = TOP_SIZE): number {
  if (n < 2) return 0;
  return n - 1 + (Math.min(k, n) - 1) * Math.ceil(Math.log2(n));
}

export function roundName(competitors: number): string {
  if (competitors <= 2) return 'Finale';
  if (competitors <= 4) return 'Demi-finale';
  if (competitors <= 8) return 'Quart de finale';
  if (competitors <= 16) return 'Huitième de finale';
  if (competitors <= 32) return 'Seizième de finale';
  return 'Premier tour';
}

interface Pending {
  a: number;
  b: number;
  /** Profondeur du match : plus elle est grande, plus le match est tôt dans le tableau. */
  depth: number;
  /** Nombre de cases sous ce match (2 en premier tour… taille du tableau en finale). */
  span: number;
}

/**
 * Vainqueur d'un tableau (cases vides = qualifié d'office). Renvoie null si un match manque :
 * les matchs jouables sont alors ajoutés à `pending`.
 */
function bracketWinner(slots: (number | null)[], answers: Record<string, number>, pending: Pending[]): number | null | undefined {
  const walk = (lo: number, hi: number, depth: number): number | null | undefined => {
    if (hi - lo === 1) return slots[lo];
    const mid = (lo + hi) >> 1;
    const left = walk(lo, mid, depth + 1);
    const right = walk(mid, hi, depth + 1);
    if (left === undefined || right === undefined) return undefined; // en attente plus bas
    if (left === null) return right;
    if (right === null) return left;
    const w = answers[pairKey(left, right)];
    if (w === left || w === right) return w;
    pending.push({ a: left, b: right, depth, span: hi - lo });
    return undefined;
  };
  return walk(0, slots.length, 0);
}

/** Prochaine étape : le duel à jouer, ou le classement final. */
export function nextStep(state: TournamentState, k = TOP_SIZE): Step {
  const n = state.ids.length;
  const target = Math.min(k, n);
  const total = estimatedMatches(n, k);
  const done = state.history.length;
  const size = n <= 1 ? 1 : 2 ** Math.ceil(Math.log2(n));
  const slots: (number | null)[] = Array.from({ length: size }, (_, i) => state.ids[i] ?? null);
  const ranking: number[] = [];
  while (ranking.length < target) {
    const pending: Pending[] = [];
    const w = bracketWinner(slots, state.answers, pending);
    if (w === undefined) {
      // Match le plus tôt dans le tableau d'abord, de gauche à droite : on joue tour par tour.
      const next = pending.sort((x, y) => y.depth - x.depth)[0];
      const round = ranking.length === 0 ? roundName(competitorsIn(next, slots)) : `Pour la ${ranking.length + 1}e place`;
      return { kind: 'match', a: next.a, b: next.b, place: ranking.length + 1, round, done, total: Math.max(total, done + 1) };
    }
    if (w === null) break;
    ranking.push(w);
    slots[slots.indexOf(w)] = null;
  }
  return { kind: 'done', ranking, done, total: done };
}

/** Nombre de participants réels encore en lice au niveau de ce match (pour nommer le tour). */
function competitorsIn(p: Pending, slots: (number | null)[]): number {
  const filled = slots.filter((s) => s !== null).length;
  const roundIndex = Math.log2(p.span) - 1; // 0 au premier tour
  return Math.max(2, Math.ceil(filled / 2 ** roundIndex));
}

export function answer(state: TournamentState, a: number, b: number, winner: number): TournamentState {
  if (winner !== a && winner !== b) return state;
  const key = pairKey(a, b);
  if (state.answers[key] !== undefined) return state;
  return { ...state, answers: { ...state.answers, [key]: winner }, history: [...state.history, key] };
}

export function undo(state: TournamentState): TournamentState {
  if (!state.history.length) return state;
  const key = state.history[state.history.length - 1];
  const answers = { ...state.answers };
  delete answers[key];
  return { ...state, answers, history: state.history.slice(0, -1) };
}

/** Même ensemble de personnages (l'ordre ne compte pas) ? */
export function sameParticipants(state: TournamentState, ids: number[]): boolean {
  const a = new Set(state.ids);
  const b = new Set(ids);
  return a.size === b.size && [...a].every((x) => b.has(x));
}
