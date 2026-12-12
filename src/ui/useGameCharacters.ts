/**
 * Personnages d'un jeu vidéo (Wikidata ou IGDB selon sa clé), 50 par page : la première, puis à
 * la demande. La liste s'affiche dès que la source répond ; les portraits manquants (wikis de
 * fans, Wikipédia) arrivent ensuite, sans changer l'ordre ni bloquer l'affichage.
 */
import { useEffect, useState } from 'react';
import { useSession } from '../backend/context';
import { betterCharacterImages, gameCharacterPage, type CharacterPage } from '../jeux/source';
import type { CharacterNode } from '../types';
import type { CharacterSource } from './components/workControls';
import { useData } from './useData';

export function useGameCharacters(key: string | null): CharacterSource {
  const { backend } = useSession();
  // Chaque page chargée garde la clé de son jeu : en passant d'un jeu à l'autre, useData garde les
  // données du précédent le temps du chargement ; on ne les montre pas (ni ne les complète) pour le nouveau.
  // Une erreur est rangée de même (sinon celle du jeu précédent resterait affichée).
  const loaded = useData<{ key: string; page: CharacterPage | null; error: unknown } | null>(
    () =>
      key
        ? gameCharacterPage(backend, key, 1).then(
            (page) => ({ key, page, error: null }),
            (error: unknown) => ({ key, page: null, error }),
          )
        : Promise.resolve(null),
    [key],
    { live: false },
  );
  const current = loaded.data && loaded.data.key === key ? loaded.data : null;
  const firstPage = current?.page ?? null;
  const [more, setMore] = useState<{ key: string; pages: CharacterPage[]; hasNext: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  // Portraits trouvés ensuite, par personnage (pour cette clé seulement).
  const [better, setBetter] = useState<{ key: string; byId: Map<number, CharacterNode> } | null>(null);
  const extra = more && more.key === key ? more : null;

  const improve = (k: string, page: CharacterPage) => {
    void betterCharacterImages(backend, k, page).then((items) => {
      const changed = items.filter((c, i) => c !== page.items[i]);
      if (!changed.length) return;
      setBetter((b) => {
        const byId = new Map(b && b.key === k ? b.byId : []);
        for (const c of changed) byId.set(c.id, c);
        return { key: k, byId };
      });
    });
  };

  useEffect(() => {
    if (key && firstPage) improve(key, firstPage);
    // `improve` ne dépend que de la session : on suit la page chargée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, firstPage]);

  const byId = better && better.key === key ? better.byId : null;
  // Une même personne peut revenir d'une page à l'autre : chacun une seule fois.
  const base = [...(firstPage?.items ?? []), ...(extra?.pages.flatMap((p) => p.items) ?? [])];
  const characters = [...new Map(base.map((c) => [c.id, byId?.get(c.id) ?? c])).values()];
  const hasMore = extra ? extra.hasNext : Boolean(firstPage?.hasNext);

  const loadMore = async () => {
    if (!key || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const pages = extra?.pages ?? [];
      const r = await gameCharacterPage(backend, key, pages.length + 2);
      setMore({ key, pages: [...pages, r], hasNext: r.hasNext });
      improve(key, r);
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  };

  return { ready: Boolean(firstPage), error: current?.error ?? null, reload: loaded.reload, characters, hasMore, loadMore, loadingMore, moreError };
}
