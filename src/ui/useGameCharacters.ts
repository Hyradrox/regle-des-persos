/** Personnages d'un jeu vidéo (Wikidata ou IGDB selon sa clé), 50 par page : la première, puis à la demande. */
import { useState } from 'react';
import { useSession } from '../backend/context';
import { gameCharacterPage } from '../jeux/source';
import type { CharacterNode } from '../types';
import type { CharacterSource } from './components/workControls';
import { useData } from './useData';

export function useGameCharacters(key: string | null): CharacterSource {
  const { backend } = useSession();
  const first = useData(() => (key ? gameCharacterPage(backend, key, 1) : Promise.resolve(null)), [key], { live: false });
  const [more, setMore] = useState<{ key: string; pages: CharacterNode[][]; hasNext: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const extra = more && more.key === key ? more : null;
  // Une même personne peut revenir d'une page à l'autre : chacun une seule fois.
  const characters = [...new Map([...(first.data?.items ?? []), ...(extra?.pages.flat() ?? [])].map((c) => [c.id, c])).values()];
  const hasMore = extra ? extra.hasNext : Boolean(first.data?.hasNext);

  const loadMore = async () => {
    if (!key || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const pages = extra?.pages ?? [];
      const r = await gameCharacterPage(backend, key, pages.length + 2);
      setMore({ key, pages: [...pages, r.items], hasNext: r.hasNext });
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  return { ready: Boolean(first.data), error: first.error, reload: first.reload, characters, hasMore, loadMore, loadingMore, moreError };
}
