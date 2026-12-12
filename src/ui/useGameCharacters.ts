/** Personnages d'un jeu vidéo (IGDB), 50 par page : la première page, puis à la demande. */
import { useState } from 'react';
import { useSession } from '../backend/context';
import { gameCharacters } from '../jeux/client';
import type { CharacterNode } from '../types';
import type { CharacterSource } from './components/workControls';
import { useData } from './useData';

export function useGameCharacters(igdbId: number | null): CharacterSource {
  const { backend } = useSession();
  const call = (r: Parameters<typeof backend.jeux>[0]) => backend.jeux(r);
  const first = useData(() => (igdbId ? gameCharacters(call, igdbId, 1) : Promise.resolve(null)), [igdbId], { live: false });
  const [more, setMore] = useState<{ key: number; pages: CharacterNode[][]; hasNext: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const extra = more && more.key === igdbId ? more : null;
  const characters = [...(first.data?.items ?? []), ...(extra?.pages.flat() ?? [])];
  const hasMore = extra ? extra.hasNext : Boolean(first.data?.hasNext);

  const loadMore = async () => {
    if (!igdbId || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const pages = extra?.pages ?? [];
      const r = await gameCharacters(call, igdbId, pages.length + 2);
      setMore({ key: igdbId, pages: [...pages, r.items], hasNext: r.hasNext });
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  return { ready: Boolean(first.data), error: first.error, reload: first.reload, characters, hasMore, loadMore, loadingMore, moreError };
}
