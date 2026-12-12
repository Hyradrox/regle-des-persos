/**
 * Sujet affiché (anime et manga, jeux vidéo, Pokémon) : choisi sur l'accueil ou dans le menu, il
 * change toute l'application (Explorer, Défilé, Mes tops, Tournoi, Ma liste, Duels, Famille).
 * Gardé dans ce navigateur. Les pages de membre ont en plus leur propre choix de sujet.
 */
import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { isUniverse, UNIVERSES, type Universe } from '../domain/universe';

const KEY = 'regle-des-persos:sujet';

interface UniverseState {
  universe: Universe;
  setUniverse: (u: Universe) => void;
}

const Ctx = createContext<UniverseState>({ universe: 'anime', setUniverse: () => undefined });

function readStored(): Universe {
  try {
    const v = localStorage.getItem(KEY);
    return isUniverse(v) ? v : 'anime';
  } catch {
    return 'anime';
  }
}

export function UniverseProvider({ children }: { children: ReactNode }) {
  const [universe, setState] = useState<Universe>(readStored);
  const setUniverse = (u: Universe) => {
    setState(u);
    try {
      localStorage.setItem(KEY, u);
    } catch {
      /* stockage indisponible : le choix ne sera pas retenu */
    }
  };
  return <Ctx.Provider value={{ universe, setUniverse }}>{children}</Ctx.Provider>;
}

export function useUniverse(): UniverseState {
  return useContext(Ctx);
}

/**
 * Choix du sujet (trois boutons). Sans `value` : le sujet de toute l'application ; avec : un choix
 * local (page d'un membre).
 */
export function UniverseSwitch({ label = 'Sujet', value, onChange, compact = false }: { label?: string; value?: Universe; onChange?: (u: Universe) => void; compact?: boolean }) {
  const global = useUniverse();
  const current = value ?? global.universe;
  const change = onChange ?? global.setUniverse;
  return (
    <div className={`universe-switch${compact ? ' universe-switch-compact' : ''}`} role="group" aria-label={label}>
      {UNIVERSES.map((u) => (
        <button key={u.id} type="button" className={`universe-btn${current === u.id ? ' on' : ''}`} aria-pressed={current === u.id} onClick={() => change(u.id)}>
          <span aria-hidden="true">{u.emoji}</span> {u.label}
        </button>
      ))}
    </div>
  );
}

/** Choix local d'un sujet, ou « Tous ». */
export type SubjectChoice = Universe | 'tous';

/**
 * Tri par sujet d'une page (profil, page d'un membre) : libellé visible, nombre de personnages
 * par sujet, et « Tous » en option. Ne change pas le sujet de l'application.
 */
export function SubjectFilter({
  label,
  value,
  onChange,
  counts,
  withAll = false,
}: {
  label: string;
  value: SubjectChoice;
  onChange: (u: SubjectChoice) => void;
  counts?: Partial<Record<Universe, number>>;
  withAll?: boolean;
}) {
  const id = useId();
  const total = counts ? Object.values(counts).reduce((a, b) => a + (b ?? 0), 0) : undefined;
  const options: { id: SubjectChoice; emoji: string; label: string; count?: number }[] = [
    ...(withAll ? [{ id: 'tous' as const, emoji: '✨', label: 'Tous', count: total }] : []),
    ...UNIVERSES.map((u) => ({ id: u.id, emoji: u.emoji, label: u.label, count: counts?.[u.id] })),
  ];
  return (
    <div className="subject-filter">
      <span className="subject-filter-label" id={id}>
        {label}
      </span>
      <div className="universe-switch universe-switch-compact" role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o.id} type="button" className={`universe-btn${value === o.id ? ' on' : ''}`} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            <span aria-hidden="true">{o.emoji}</span> {o.label}
            {o.count !== undefined ? (
              <span className="universe-count">
                {' '}
                {o.count}
                <span className="sr-only"> personnage{o.count > 1 ? 's' : ''}</span>
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
