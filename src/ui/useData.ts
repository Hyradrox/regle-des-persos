/**
 * Chargement de données avec rechargement automatique : après une modification faite dans
 * l'application, quand l'onglet redevient visible (un autre membre a pu jouer), et
 * éventuellement à intervalle régulier (duels en cours).
 */
import { useCallback, useEffect, useState } from 'react';
import { onDataChange } from '../backend/events';

export interface DataState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

export function useData<T>(load: () => Promise<T>, deps: readonly unknown[], options: { poll?: number; live?: boolean } = {}): DataState<T> {
  const [state, setState] = useState<{ data: T | undefined; error: unknown; loading: boolean }>({ data: undefined, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const live = options.live ?? true;

  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error: unknown) => alive && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      alive = false;
    };
    // `load` change à chaque rendu : on suit les dépendances déclarées par l'appelant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  useEffect(() => {
    if (!live) return undefined;
    const off = onDataChange(reload);
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    const id = options.poll ? window.setInterval(() => document.visibilityState === 'visible' && reload(), options.poll) : undefined;
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisible);
      if (id) window.clearInterval(id);
    };
  }, [live, options.poll, reload]);

  return { ...state, reload };
}

/** Valeur retardée (recherche au fil de la frappe). */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}
