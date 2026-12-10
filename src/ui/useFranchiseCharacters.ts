/**
 * Personnages d'un anime complet, chargés par étapes pour ménager la limite d'AniList (30
 * requêtes par minute, chaque œuvre comptant pour une) : d'abord la première saison et le manga,
 * puis, à chaque « Plus de personnages », les autres saisons, puis les pages suivantes.
 */
import { useState } from 'react';
import { characterPlan, fetchCharacters, mergeCharacters, type CharacterTask, type Franchise } from '../anilist/franchise';
import type { CharacterNode } from '../types';
import { useData } from './useData';

const STEP = 4;

interface More {
  key: string;
  lists: CharacterNode[][];
  /** Pages suivantes connues (œuvres qui ont encore des personnages). */
  next: CharacterTask[];
  /** Saisons déjà demandées (le plan peut grandir quand d'autres saisons sont trouvées). */
  started: number[];
}

export function useFranchiseCharacters(f: Franchise | undefined) {
  const plan = f ? characterPlan(f) : null;
  const key = plan ? plan.first.join(',') : '';
  const first = useData(async () => (plan ? fetchCharacters(plan.first.map((id): CharacterTask => [id, 1])) : null), [key], { live: false });
  const [more, setMore] = useState<More | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);

  const state: More | null = more?.key === key ? more : first.data && plan ? { key, lists: [], next: first.data.next, started: [] } : null;
  const rest = plan && state ? plan.rest.filter((id) => !state.started.includes(id)) : [];
  const characters = mergeCharacters([first.data?.items ?? [], ...(state?.lists ?? [])]);

  const loadMore = async () => {
    if (!state || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const fromRest = rest.length > 0;
      const batch = rest.slice(0, STEP);
      const tasks: CharacterTask[] = fromRest ? batch.map((id): CharacterTask => [id, 1]) : state.next.slice(0, STEP);
      const r = await fetchCharacters(tasks);
      setMore({
        key,
        lists: [...state.lists, r.items],
        next: fromRest ? [...state.next, ...r.next] : [...state.next.slice(STEP), ...r.next],
        started: fromRest ? [...state.started, ...batch] : state.started,
      });
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    ready: Boolean(first.data),
    error: first.error,
    reload: first.reload,
    characters,
    hasMore: Boolean(state && (rest.length || state.next.length)),
    loadMore,
    loadingMore,
    moreError,
  };
}
