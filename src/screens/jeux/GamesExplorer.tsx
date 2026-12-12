/** Explorer, sujet jeux vidéo (Wikidata ou IGDB) : les plus connus d'abord, recherche par titre. */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { MediaCardInfo } from '../../anilist/client';
import { useSession } from '../../backend/context';
import { GameCredit } from '../../jeux/Credit';
import { GAME_SORTS, gameSource, popularGames, searchGames, SOURCE_NAME } from '../../jeux/source';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid } from '../../ui/components/basics';
import { MediaCard, MediaGrid } from '../../ui/components/media';
import { useData, useDebounced } from '../../ui/useData';


function Popular({ tri }: { tri: string }) {
  const { backend } = useSession();
  const [pages, setPages] = useState(1);
  const list = useData(async () => {
    const all: MediaCardInfo[] = [];
    let hasNext = false;
    for (let p = 1; p <= pages; p += 1) {
      const r = await popularGames(backend, p, tri);
      all.push(...r.items);
      hasNext = r.hasNext;
    }
    return { items: all, hasNext };
  }, [pages, tri], { live: false });
  if (list.error) return <ErrorBox error={list.error} onRetry={list.reload} />;
  if (!list.data) return <SkeletonGrid count={8} label={`Chargement depuis ${SOURCE_NAME[gameSource()]}…`} />;
  return (
    <>
      <MediaGrid>
        {list.data.items.map((g) => (
          <MediaCard key={g.id} media={g} />
        ))}
      </MediaGrid>
      {list.data.hasNext ? (
        <p className="center">
          <button type="button" className="btn btn-secondary" onClick={() => setPages((n) => n + 1)}>
            Voir plus
          </button>
        </p>
      ) : null}
    </>
  );
}

function Search({ q }: { q: string }) {
  const { backend } = useSession();
  const res = useData(() => searchGames(backend, q), [q], { live: false });
  if (res.error) return <ErrorBox error={res.error} onRetry={res.reload} />;
  if (!res.data) return <SkeletonGrid count={8} label="Recherche…" />;
  if (!res.data.length) return <EmptyState>Aucun jeu trouvé. Essayez le titre complet ou le titre anglais (par exemple « The Legend of Zelda »).</EmptyState>;
  return (
    <MediaGrid>
      {res.data.map((g) => (
        <MediaCard key={g.id} media={g} />
      ))}
    </MediaGrid>
  );
}

export function GamesExplorer() {
  const { self } = useSession();
  const canSort = Boolean(self?.canSort);
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const search = useDebounced(q.trim(), 450);
  const asked = params.get('tri');
  const tri = canSort && GAME_SORTS[gameSource()].some((t) => t.id === asked) ? String(asked) : GAME_SORTS[gameSource()][0].id;
  return (
    <>
      <PageHeader title="Explorer" subtitle="Les jeux vidéo, les plus connus d’abord. Ouvrez un jeu pour réserver ses personnages." />
      <div className="filters" role="search">
        <div className="field field-grow">
          <label htmlFor="games-q">Titre</label>
          <input
            id="games-q"
            type="search"
            value={q}
            maxLength={80}
            placeholder="Zelda, Mario, Final Fantasy…"
            onChange={(e) => {
              setQ(e.target.value);
              const next = new URLSearchParams(params);
              if (e.target.value.trim()) next.set('q', e.target.value.trim());
              else next.delete('q');
              setParams(next, { replace: true });
            }}
          />
        </div>
        {canSort && search.length < 2 ? (
          <div className="field">
            <label htmlFor="games-sort">Classement</label>
            <select
              id="games-sort"
              value={tri}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                if (e.target.value !== GAME_SORTS[gameSource()][0].id) next.set('tri', e.target.value);
                else next.delete('tri');
                setParams(next, { replace: true });
              }}
            >
              {GAME_SORTS[gameSource()].map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      {search.length >= 2 ? <Search key={`${gameSource()}-${search}`} q={search} /> : <Popular key={`${gameSource()}-${tri}`} tri={tri} />}
      <GameCredit source={gameSource()} />
    </>
  );
}
