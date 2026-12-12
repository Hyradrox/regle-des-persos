/**
 * Défilé, selon le sujet : anime (ici), jeux vidéo (jeux/GamesDefile), jeux Pokémon
 * (pokemon/PokemonDefile).
 *
 * Anime : ils passent un par un, toutes saisons réunies (« anime complet ») avec tous leurs
 * personnages. On touche ses préférés dans l'ordre ; dès que le top est complet, il est enregistré
 * et l'anime suivant arrive tout seul. Les anime déjà traités ou passés ne reviennent pas.
 * Les plus populaires d'abord ; seul un membre qui en a le droit (profiles.can_sort) change l'ordre.
 * JoJo passe partie par partie : toutes ses parties suivent la première œuvre JoJo de la liste.
 */
import { useEffect, useRef, useState } from 'react';
import { PickStage, readJson, SizePicker, writeJson } from './defile/common';
import { GamesDefile } from './jeux/GamesDefile';
import { PokemonDefile } from './pokemon/PokemonDefile';
import { useUniverse } from '../ui/universe';
import { Link } from 'react-router';
import { defilePage, type DefileAnime, type MediaSort } from '../anilist/client';
import { franchiseSummary, franchiseTitle, getFranchise, type FranchisePart } from '../anilist/franchise';
import { formatLabel } from '../anilist/map';
import { useSession } from '../backend/context';
import { GENRES, genreLabel } from '../domain/genres';
import { isJojoTitle } from '../domain/jojo';
import type { Member, TopSize } from '../types';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid } from '../ui/components/basics';
import { useData } from '../ui/useData';
import { useFrenchTitles } from '../ui/useFrench';
import { useFranchiseCharacters } from '../ui/useFranchiseCharacters';

const SORTS: { id: MediaSort; label: string }[] = [
  { id: 'POPULARITY_DESC', label: 'Les plus populaires' },
  { id: 'TRENDING_DESC', label: 'Tendances du moment' },
  { id: 'SCORE_DESC', label: 'Les mieux notés' },
];
const DEFAULT_SORT: MediaSort = 'POPULARITY_DESC';

/** Une partie de JoJo, présentée comme un anime du défilé. */
function partAnime(p: FranchisePart, from: DefileAnime): DefileAnime {
  const first = p.seasons[0];
  return { ...from, id: p.rootId, title: p.title, image: first.image, banner: null, format: first.format, year: first.year, score: null, isSequel: false };
}

interface StageProps {
  anime: DefileAnime;
  title: string;
  size: TopSize;
  memberById: Map<string, Member>;
  meId: string;
  isHandled: (rootId: number) => boolean;
  onDone: (ids: number[]) => void;
  onSkip: (ids: number[]) => void;
}

/** Un anime du défilé : l'anime complet (saisons réunies, manga) et la grille de ses personnages. */
function Stage({ anime, title, size, memberById, meId, isHandled, onDone, onSkip }: StageProps) {
  // Parcours économe (une requête le plus souvent) ; les autres saisons seulement à la demande.
  const [allSeasons, setAllSeasons] = useState(false);
  const franchise = useData(() => getFranchise(anime.id, { lazy: !allSeasons }), [anime.id, allSeasons], { live: false });
  const incomplete = franchise.data?.complete === false;
  const seasons = franchise.data?.seasons ?? [];
  const rootId = franchise.data?.rootId ?? anime.id;
  const root = seasons.find((s) => s.id === rootId);
  const rootFrench = useFrenchTitles(root && rootId !== anime.id ? [{ id: root.id, type: 'ANIME' }] : []);
  // Une partie de JoJo a son propre titre ; sinon, celui de la première saison.
  const displayTitle = franchise.data?.title ?? franchiseTitle(rootId === anime.id || !root ? title : rootFrench({ id: root.id, type: 'ANIME', title: root.title }));
  const isPart = Boolean(franchise.data?.parts);
  // Personnages des saisons et du manga d'origine.
  const chars = useFranchiseCharacters(franchise.data);
  const sources = franchise.data?.sources ?? [];
  const summary = franchiseSummary({ seasons, sources, complete: franchise.data?.complete });

  // Une saison dont l'anime complet est déjà traité : on passe tout de suite.
  const duplicate = Boolean(franchise.data && rootId !== anime.id && isHandled(rootId));
  useEffect(() => {
    if (duplicate) onSkip([anime.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplicate]);

  const ref = { id: rootId, type: 'ANIME' as const, title: displayTitle, image: root?.image ?? anime.image };
  const meta = [formatLabel(anime.format), anime.year, ...anime.genres.slice(0, 3).map(genreLabel)].filter(Boolean).join(' · ');
  const eyebrow = [isPart ? `JoJo, partie par partie · ${seasons.length > 1 ? `${seasons.length} saisons réunies` : '1 saison'}` : summary.seasons ? `Anime complet · ${summary.seasons}` : 'Anime', summary.manga].filter(Boolean).join(' · ');

  return (
    <PickStage
      work={ref}
      href={`/anime/${rootId}`}
      eyebrow={eyebrow}
      meta={meta}
      backdrop={anime.banner ?? anime.image}
      details={
        seasons.length > 1 || sources.length ? (
          <details className="seasons">
            <summary>{sources.length ? `Œuvres réunies (${seasons.length + sources.length})` : `Saisons réunies (${seasons.length})`}</summary>
            <ol className="season-list">
              {[...seasons, ...sources].map((s) => (
                <li key={s.id}>
                  {s.title}
                  <span className="muted">
                    {' '}
                    · {formatLabel(s.format)}
                    {s.year ? ` ${s.year}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        ) : null
      }
      chars={chars}
      extraMore={incomplete ? { label: allSeasons ? 'Recherche des autres saisons…' : 'Plus de personnages (autres saisons)', busy: allSeasons, onClick: () => setAllSeasons(true) } : null}
      error={franchise.error}
      onRetry={franchise.reload}
      size={size}
      memberById={memberById}
      meId={meId}
      thisWork="cet anime"
      source="AniList"
      onDone={() => onDone([anime.id, rootId])}
      onSkip={() => onSkip([anime.id, rootId])}
    />
  );
}

function AnimeDefile() {
  const { backend, me, memberById, self } = useSession();
  const canSort = Boolean(self?.canSort);
  const [chosenSort, setSort] = useState<MediaSort>(() => readJson<MediaSort>('tri', DEFAULT_SORT));
  const sort = canSort && SORTS.some((s) => s.id === chosenSort) ? chosenSort : DEFAULT_SORT;
  const [genre, setGenre] = useState(() => readJson<string>('genre', ''));
  const [size, setSize] = useState<TopSize>(() => readJson<TopSize>('taille', 3));
  const [pageCount, setPageCount] = useState(1);
  const [skipped, setSkipped] = useState<number[]>(() => readJson<number[]>(`passes:${me.id}`, []));
  const [done, setDone] = useState<number[]>([]);
  /** Nombre d'anime faits (un anime peut ajouter deux identifiants : la saison listée et la première). */
  const [doneCount, setDoneCount] = useState(0);
  const announce = useRef<HTMLParagraphElement>(null);

  const pages = useData(() => Promise.all(Array.from({ length: pageCount }, (_, i) => defilePage({ page: i + 1, sort, genre }))), [pageCount, sort, genre], { live: false });
  const anime = (pages.data ?? []).flatMap((p) => p.items);
  const hasNext = pages.data?.[pages.data.length - 1]?.hasNext ?? false;
  const french = useFrenchTitles(anime);
  const tops = useData(async () => new Set((await backend.topsOf(me.id)).map((t) => t.animeId)), [backend, me.id]);

  // JoJo : toutes ses parties passent à la suite, à la place de la première œuvre JoJo de la liste
  // (quelle que soit la saison) ; les autres saisons de JoJo venues de la liste sont retirées.
  const handled = (id: number) => skipped.includes(id) || done.includes(id) || Boolean(tops.data?.has(id));
  const jojoAnchor = anime.find((a) => isJojoTitle(a.title));
  // JoJo coûte plusieurs requêtes (dix saisons) : ses parties ne sont cherchées qu'à l'approche.
  const anchorIndex = jojoAnchor ? anime.indexOf(jojoAnchor) : -1;
  const jojoNear = anchorIndex >= 0 && anime.slice(0, anchorIndex).filter((a) => !a.isSequel && !handled(a.id)).length < 3;
  const jojo = useData(async () => (jojoAnchor && jojoNear ? { anchorId: jojoAnchor.id, franchise: await getFranchise(jojoAnchor.id) } : null), [jojoAnchor && jojoNear ? jojoAnchor.id : 0], { live: false });
  // Prêt quand les parties chargées sont bien celles de cette œuvre (pas celles d'un ancien réglage).
  const jojoReady = !jojoAnchor || !jojoNear || Boolean(jojo.error) || jojo.data?.anchorId === jojoAnchor.id;
  const jojoParts = jojoAnchor && jojo.data?.anchorId === jojoAnchor.id ? jojo.data.franchise.parts : undefined;
  const parts = jojoAnchor && jojoParts ? jojoParts.map((p) => partAnime(p, jojoAnchor)) : [];
  const jojoIds = new Set(jojoParts?.flatMap((p) => p.seasons.map((x) => x.id)));
  const queue = anime.flatMap((a) => (a === jojoAnchor && parts.length ? parts : jojoIds.has(a.id) ? [] : [a]));

  // Les saisons 2, 3… ne sont pas listées : elles font partie de l'anime complet de leur saison 1.
  const todo = queue.filter((a) => !a.isSequel && !handled(a.id));
  const current = tops.data ? todo[0] : undefined;

  // Défilé sans fin : tant qu'AniList a d'autres anime, la page suivante se charge toute seule dès
  // qu'il en reste moins de 3 à voir (même si toute une page est déjà faite ou passée).
  const loadedPages = pages.data?.length ?? 0;
  // (Mise à jour pendant le rendu, comme le recommande React : elle ne se répète pas, puisque la
  // page demandée n'est pas encore chargée au rendu suivant.)
  const needMore = Boolean(tops.data) && jojoReady && loadedPages === pageCount && hasNext && todo.length < 3;
  if (needMore) setPageCount(pageCount + 1);

  /** Après chaque anime : le suivant est annoncé (lecteurs d'écran). */
  const advance = () => {
    window.setTimeout(() => announce.current?.focus(), 50);
  };

  const header = (
    <PageHeader title="Défilé">
      <div className="defile-toolbar">
        <SizePicker
          size={size}
          what="anime"
          onChange={(v) => {
            setSize(v);
            writeJson('taille', v);
          }}
        />
        <details className="defile-settings">
          <summary>Réglages</summary>
          <div className="defile-settings-panel">
            {canSort ? (
              <div className="field">
                <label htmlFor="defile-sort">Ordre</label>
                <select
                  id="defile-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as MediaSort);
                    writeJson('tri', e.target.value);
                    setPageCount(1);
                  }}
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="small muted">Les anime passent du plus populaire au moins populaire.</p>
            )}
            <div className="field">
              <label htmlFor="defile-genre">Genre</label>
              <select
                id="defile-genre"
                value={genre}
                onChange={(e) => {
                  setGenre(e.target.value);
                  writeJson('genre', e.target.value);
                  setPageCount(1);
                }}
              >
                <option value="">Tous</option>
                {GENRES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
            {skipped.length ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSkipped([]);
                  writeJson(`passes:${me.id}`, []);
                }}
              >
                Revoir les {skipped.length} anime passés
              </button>
            ) : null}
          </div>
        </details>
      </div>
    </PageHeader>
  );

  if (pages.error || tops.error) return (
    <>
      {header}
      <ErrorBox error={pages.error ?? tops.error} onRetry={pages.error ? pages.reload : tops.reload} />
    </>
  );
  if (!pages.data || !tops.data) return (
    <>
      {header}
      <SkeletonGrid count={8} />
    </>
  );

  return (
    <>
      {header}
      <p className="sr-only" tabIndex={-1} ref={announce} aria-live="polite">
        {current ? `Anime suivant : ${french(current)}` : ''}
      </p>
      {current && !(current === jojoAnchor && !jojoReady) ? (
        <>
          <p className="defile-count">
            {doneCount ? <span className="tag tag-ok">{doneCount} fait{doneCount > 1 ? 's' : ''}</span> : null}
            <span className="muted">
              encore {todo.length}
              {hasNext ? '+' : ''} à venir
            </span>
          </p>
          <Stage
            key={current.id}
            anime={current}
            title={french(current)}
            size={size}
            memberById={memberById}
            meId={me.id}
            isHandled={handled}
            onDone={(ids) => {
              setDone((d) => [...d, ...ids]);
              setDoneCount((n) => n + 1);
              advance();
            }}
            onSkip={(ids) => {
              const next = [...skipped, ...ids].slice(-500);
              setSkipped(next);
              writeJson(`passes:${me.id}`, next);
              advance();
            }}
          />
        </>
      ) : current || hasNext ? (
        // JoJo arrive (ses parties se chargent) ou la page suivante d'AniList se charge.
        <SkeletonGrid count={8} label={current ? 'Chargement des parties de JoJo…' : 'Recherche des anime suivants…'} />
      ) : (
        <EmptyState icon="🏁" action={<Link className="btn btn-primary" to="/tournoi">Lancer le tournoi</Link>}>
          Plus aucun anime dans cette liste. {canSort ? 'Changez l’ordre ou le genre' : 'Changez le genre'} dans les réglages, ou passez au tournoi.
        </EmptyState>
      )}
      {doneCount ? (
        <p className="center">
          <Link to="/tournoi">Fini de choisir ? Lancez le tournoi pour votre Top 10 de tous les temps →</Link>
        </p>
      ) : null}
    </>
  );
}

/** Le défilé change avec le sujet. */
export default function Defile() {
  const { universe } = useUniverse();
  if (universe === 'jeux') return <GamesDefile />;
  if (universe === 'pokemon') return <PokemonDefile />;
  return <AnimeDefile />;
}
