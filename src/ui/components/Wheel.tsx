/**
 * Roue des jeux. Le jeu est déjà tiré par la base : la roue ne fait que l'afficher en tournant
 * jusqu'à lui (impossible de relancer pour changer de jeu). Mouvement réduit : pas d'animation.
 */
import { useEffect, useState } from 'react';
import { GAMES, gameById, SEGMENT_DEG, slicePath, wheelRotation } from '../../domain/games';
import type { GameId } from '../../types';

const SIZE = 260;
const R = 120;
const C = SIZE / 2;

export function Wheel({ game, spin, onDone }: { game: GameId | null; spin: boolean; onDone?: () => void }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const target = game ? wheelRotation(game) : 0;
  // Sans animation, la roue est déjà sur le résultat.
  const [rotation, setRotation] = useState(() => (spin && !reduced ? 0 : target));
  const [done, setDone] = useState(!spin || reduced || !game);

  useEffect(() => {
    if (!game || !spin || reduced) return undefined;
    const id = window.setTimeout(() => setRotation(target), 50);
    const end = window.setTimeout(() => {
      setDone(true);
      onDone?.();
    }, 4300);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(end);
    };
    // Une seule animation par affichage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, spin]);

  const result = gameById(game);
  return (
    <figure className="wheel">
      <div className="wheel-box">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="wheel-svg" role="img" aria-label={result && done ? `Roue des jeux : ${result.label}` : 'Roue des jeux'}>
          <g className="wheel-spin" style={{ transform: `rotate(${rotation}deg)` }}>
            {GAMES.map((g, i) => {
              const mid = i * SEGMENT_DEG + SEGMENT_DEG / 2;
              const rad = ((mid - 90) * Math.PI) / 180;
              return (
                <g key={g.id}>
                  <path d={slicePath(C, C, R, i * SEGMENT_DEG, (i + 1) * SEGMENT_DEG)} fill={g.color} stroke="#0b0a14" strokeWidth={2} />
                  <text x={C + R * 0.62 * Math.cos(rad)} y={C + R * 0.62 * Math.sin(rad)} transform={`rotate(${mid} ${C + R * 0.62 * Math.cos(rad)} ${C + R * 0.62 * Math.sin(rad)})`} className="wheel-label" textAnchor="middle" dominantBaseline="middle">
                    {g.emoji}
                  </text>
                </g>
              );
            })}
            <circle cx={C} cy={C} r={18} fill="#0b0a14" stroke="#fff" strokeWidth={3} />
          </g>
          <path d={`M ${C - 13} 2 L ${C + 13} 2 L ${C} 30 Z`} fill="#fff" stroke="#0b0a14" strokeWidth={2} />
        </svg>
      </div>
      <figcaption aria-live="polite">
        {!game ? 'La roue sera lancée quand le défi sera accepté.' : done && result ? (
          <>
            <span className="wheel-result">
              {result.emoji} {result.label}
            </span>
            <span className="small muted"> : {result.hint}</span>
          </>
        ) : (
          'La roue tourne…'
        )}
      </figcaption>
      <ul className="wheel-legend" aria-label="Les cinq jeux possibles">
        {GAMES.map((g) => (
          <li key={g.id} className={done && g.id === game ? 'on' : undefined}>
            <span className="dot" style={{ background: g.color }} aria-hidden="true" /> {g.emoji} {g.label}
          </li>
        ))}
      </ul>
    </figure>
  );
}
