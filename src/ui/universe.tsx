/**
 * Sujet affiché (anime et manga, jeux vidéo, Pokémon) : choisi sur l'accueil ou dans le menu, il
 * change toute l'application (Explorer, Défilé, Mes tops, Tournoi, Ma liste, Duels, Famille).
 * Gardé dans ce navigateur. Les pages de membre ont en plus leur propre choix de sujet.
 */
import { createContext, useContext, useState, type ReactNode } from 'react';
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
