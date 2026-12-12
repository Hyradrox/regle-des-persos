/** Explorer, sujet jeux vidéo (IGDB) : les plus populaires d'abord, recherche par titre. */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { MediaCardInfo } from '../../anilist/client';
import { useSession } from '../../backend/context';
import { popularGames, searchGames } from '../../jeux/client';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid } from '../../ui/components/basics';
import { MediaCard, MediaGrid } from '../../ui/components/media';
import { useData, useDebounced } from '../../ui/useData';

type Tri = 'populaires' | 'notes';

function Popular({ tri }: { tri: Tri }) {
  const { backend } = useSession();
  const [pages, setPages] = useState(1);
  const list = useData(async () => {
    const all: MediaCardInfo[] = [];
    let hasNext = false;
    for (let p = 1; p <= pages; p += 1) {
      const r = await popularGames((req) => backend.jeux(req), p, tri);
      all.push(...r.items);
      hasNext = r.hasNext;
    }
    return { items: all, hasNext };
  }, [pages, tri], { live: false });
  if (list.error) return <ErrorBox error={list.error} onRetry={list.reload} />;
  if (!list.data) return <SkeletonGrid count={8} label="Chargement depuis IGDB…" />;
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
  const res = useData(() => searchGames((req) => backend.jeux(req), q), [q], { live: false });
  if (res.error) return <ErrorBox error={res.error} onRetry={res.reload} />;
  if (!res.data) return <SkeletonGrid count={8} label="Recherche…" />;
  if (!res.data.length) return <EmptyState>Aucun jeu trouvé. Essayez le titre anglais (par exemple « The Legend of Zelda »).</EmptyState>;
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
  const tri: Tri = canSort && params.get('tri') === 'notes' ? 'notes' : 'populaires';
  return (
    <>
      <PageHeader title="Explorer" subtitle="Les jeux vidéo, les plus populaires d’abord. Ouvrez un jeu pour réserver ses personnages." />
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
                if (e.target.value === 'notes') next.set('tri', 'notes');
                else next.delete('tri');
                setParams(next, { replace: true });
              }}
            >
              <option value="populaires">Les plus populaires</option>
              <option value="notes">Les mieux notés</option>
            </select>
          </div>
        ) : null}
      </div>
      {search.length >= 2 ? <Search key={search} q={search} /> : <Popular key={tri} tri={tri} />}
      <p className="small muted credit">
        Données et images :{' '}
        <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
          IGDB.com<span className="sr-only"> (nouvel onglet)</span>
        </a>
        .
      </p>
    </>
  );
}
