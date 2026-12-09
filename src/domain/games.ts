/** Les 5 jeux de la roue des duels, et la géométrie de la roue. Fonctions pures (tests/domain.test.ts). */
import type { GameId } from '../types';

export interface Game {
  id: GameId;
  label: string;
  hint: string;
  emoji: string;
  color: string;
}

/** Ordre = ordre des parts de la roue, dans le sens des aiguilles d'une montre depuis le haut. */
export const GAMES: readonly Game[] = [
  { id: 'smash', label: 'Smash Bros.', hint: 'Super Smash Bros., en 1 contre 1', emoji: '💥', color: '#e11d48' },
  { id: 'fifa', label: 'FIFA / EA FC', hint: 'un match de foot', emoji: '⚽', color: '#16a34a' },
  { id: 'combat_anime', label: 'Combat anime', hint: 'Dragon Ball FighterZ ou un autre jeu de combat anime', emoji: '🐉', color: '#ea580c' },
  { id: 'mario_kart', label: 'Mario Kart', hint: 'une course ou une coupe', emoji: '🏎️', color: '#2563eb' },
  { id: 'wii_sports', label: 'Wii Sports', hint: 'tennis, bowling, boxe…', emoji: '🎳', color: '#7c3aed' },
];

export const GAME_IDS = GAMES.map((g) => g.id);

export function gameById(id: GameId | null | undefined): Game | undefined {
  return GAMES.find((g) => g.id === id);
}

export const SEGMENT_DEG = 360 / GAMES.length;

/**
 * Rotation finale de la roue (en degrés, sens horaire) pour que la part du jeu tiré
 * s'arrête sous le pointeur, en haut, après `turns` tours complets.
 */
export function wheelRotation(game: GameId, turns = 5): number {
  const index = GAME_IDS.indexOf(game);
  if (index < 0) throw new Error(`Jeu inconnu : ${game}`);
  const center = index * SEGMENT_DEG + SEGMENT_DEG / 2;
  return turns * 360 + (360 - center);
}

/** Jeu sous le pointeur pour une rotation donnée (vérifie wheelRotation). */
export function gameAtRotation(rotationDeg: number): GameId {
  const angle = (((360 - (rotationDeg % 360)) % 360) + 360) % 360;
  return GAMES[Math.floor(angle / SEGMENT_DEG) % GAMES.length].id;
}

/** Chemin SVG d'une part de roue (centre cx, cy, rayon r), de `start` à `end` degrés depuis le haut. */
export function slicePath(cx: number, cy: number, r: number, start: number, end: number): string {
  const point = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(rad)).toFixed(2)} ${(cy + r * Math.sin(rad)).toFixed(2)}`;
  };
  const large = end - start > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${point(start)} A ${r} ${r} 0 ${large} 1 ${point(end)} Z`;
}
