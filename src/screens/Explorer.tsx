/**
 * Explorer AniList : les plus populaires d'abord, recherche, filtre par genre. Seul un membre qui en
 * a le droit (profiles.can_sort, accordé par l'administrateur) choisit un autre classement.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { searchMedia, type MediaCardInfo, type MediaSort } from '../anilist/client';
import { useSession } from '../backend/context';
import { GENRES } from '../domain/genres';
import type { MediaType } from '../types';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid, Tabs } from '../ui/components/basics';
import { MediaCard, MediaGrid } from '../ui/components/media';
import { useData, useDebounced } from '../ui/useData';
import { useFrenchTitles } from '../ui/useFrench';
import { useUniverse } from '../ui/universe';
import { GamesExplorer } from './jeux/GamesExplorer';
import { PokemonGames } from './pokemon/PokemonGames';

const SORTS: { id: MediaSort; label: string }[] = [
  { id: 'POPULARITY_DESC', label: 'Les plus populaires' },
  { id: 'TRENDING_DESC', label: 'Tendances' },
  { id: 'SCORE_DESC', label: 'Les mieux notés' },
];
const DEFAULT_SORT: MediaSort = 'POPULARITY_DESC';

function Results({ type, search, genre, sort }: { type: MediaType; search: string; genre: string; sort: MediaSort }) {
  const [pages, setPages] = useState(1);
  const [extra, setExtra] = useState<MediaCardInfo[]>([]);
  const [more, setMore] = useState<{ loading: boolean; error: unknown; hasNext: boolean | null }>({ loading: false, error: null, hasNext: null });
  const first = useData(() => searchMedia({ type, search, genre, sort }), [type, search, genre, sort], { live: false });
  const all = [...(first.data?.items ?? []), ...extra];
  const french = useFrenchTitles(all);

  if (first.error) return <ErrorBox error={first.error} onRetry={first.reload} />;
  if (!first.data) return <SkeletonGrid count={8} label="Chargement depuis AniList…" />;
  const items = [...first.data.items, ...extra];
  const hasNext = more.hasNext ?? first.data.hasNext;
  if (!items.length) return <EmptyState>Aucun résultat. Essayez un autre titre (en anglais ou en japonais romanisé, par exemple « Shingeki no Kyojin »).</EmptyState>;

  const loadMore = async () => {
    setMore({ loading: true, error: null, hasNext });
    try {
      const next = await searchMedia({ type, search, genre, sort, page: pages + 1 });
      setExtra((x) => [...x, ...next.items.filter((m) => !items.some((i) => i.id === m.id))]);
      setPages((p) => p + 1);
      setMore({ loading: false, error: null, hasNext: next.hasNext });
    } catch (error) {
      setMore({ loading: false, error, hasNext });
    }
  };

  return (
    <>
      <MediaGrid>
        {items.map((m) => (
          <MediaCard key={m.id} media={{ ...m, title: french(m) }} />
        ))}
      </MediaGrid>
      {more.error ? <ErrorBox error={more.error} /> : null}
      {hasNext ? (
        <p className="center">
          <button type="button" className="btn btn-secondary" disabled={more.loading} onClick={() => void loadMore()}>
            {more.loading ? 'Chargement…' : 'Voir plus'}
          </button>
        </p>
      ) : null}
    </>
  );
}

function AnimeExplorer() {
  const [params, setParams] = useSearchParams();
  const { self } = useSession();
  const canSort = Boolean(self?.canSort);
  const type: MediaType = params.get('type') === 'manga' ? 'MANGA' : 'ANIME';
  const genre = params.get('genre') ?? '';
  const sort = (canSort ? SORTS.find((s) => s.id === params.get('tri'))?.id : undefined) ?? DEFAULT_SORT;
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const search = useDebounced(q.trim(), 450);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const link = (t: 'anime' | 'manga') => {
    const next = new URLSearchParams(params);
    if (t === 'manga') next.set('type', 'manga');
    else next.delete('type');
    return `/explorer${next.size ? `?${next}` : ''}`;
  };
  const effectiveSearch = search.length >= 2 ? search : '';

  return (
    <>
      <PageHeader title="Explorer" subtitle="Toutes les œuvres d’AniList, les plus populaires d’abord. Ouvrez un anime pour choisir vos personnages." />
      <Tabs
        label="Type d’œuvre"
        items={[
          { to: link('anime'), label: 'Anime', current: type === 'ANIME' },
          { to: link('manga'), label: 'Manga', current: type === 'MANGA' },
        ]}
      />
      <div className="filters" role="search">
        <div className="field field-grow">
          <label htmlFor="explore-q">Titre</label>
          <input
            id="explore-q"
            type="search"
            value={q}
            maxLength={100}
            placeholder={type === 'ANIME' ? 'One Piece, Demon Slayer…' : 'Berserk, Vagabond…'}
            onChange={(e) => {
              setQ(e.target.value);
              update({ q: e.target.value.trim() });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="explore-genre">Genre</label>
          <select id="explore-genre" value={genre} onChange={(e) => update({ genre: e.target.value })}>
            <option value="">Tous</option>
            {GENRES.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </div>
        {canSort && !effectiveSearch ? (
          <div className="field">
            <label htmlFor="explore-sort">Classement</label>
            <select id="explore-sort" value={sort} onChange={(e) => update({ tri: e.target.value === DEFAULT_SORT ? '' : e.target.value })}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <Results key={`${type}|${effectiveSearch}|${genre}|${sort}`} type={type} search={effectiveSearch} genre={genre} sort={sort} />
      <p className="small muted credit">
        Données et images : <a href="https://anilist.co" target="_blank" rel="noopener noreferrer">AniList<span className="sr-only"> (nouvel onglet)</span></a> ; titres français : <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">Wikidata<span className="sr-only"> (nouvel onglet)</span></a>. Contenus réservés aux adultes exclus.
      </p>
    </>
  );
}

/** L'Explorer change avec le sujet : anime et manga, jeux vidéo, jeux Pokémon. */
export default function Explorer() {
  const { universe } = useUniverse();
  if (universe === 'jeux') return <GamesExplorer />;
  if (universe === 'pokemon') {
    return (
      <>
        <PageHeader title="Explorer" subtitle="Les jeux Pokémon : choisissez-en un pour y composer votre équipe (6 Pokémon, un légendaire, un fabuleux)." />
        <PokemonGames />
      </>
    );
  }
  return <AnimeExplorer />;
}
