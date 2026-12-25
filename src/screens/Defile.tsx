/**
 * Défilé, selon le sujet : anime (ici), jeux vidéo (jeux/GamesDefile), jeux Pokémon
 * (pokemon/PokemonDefile).
 *
 * Anime : ils passent un par un, toutes saisons réunies (« anime complet ») avec tous leurs
 * personnages. On touche ses préférés dans l'ordre (n°1, n°2… jusqu'à 5), puis « Valider » : le top
 * a la taille de la sélection et l'anime suivant arrive (defile/common). Ne reviennent pas : les anime passés, et ceux où l'on a déjà
 * quelque chose (un top, un personnage, même gagné en duel, sur l'une de ses saisons ou son manga,
 * ou l'un de ses personnages pris ailleurs) ; ceux-là sont passés sans même s'afficher.
 * Les plus populaires d'abord ; seul un membre qui en a le droit (profiles.can_sort) change l'ordre.
 * JoJo passe partie par partie : toutes ses parties suivent la première œuvre JoJo de la liste, y
 * compris les parties 8 et 9, qui n'existent qu'en manga (manga ouverts, src/domain/manga.ts).
 * Gantz se joue sur son manga.
 */
import { useEffect, useRef, useState } from 'react';
import { PickStage, readJson, writeJson } from './defile/common';
import { GamesDefile } from './jeux/GamesDefile';
import { PokemonDefile } from './pokemon/PokemonDefile';
import { useUniverse } from '../ui/universe';
import { Link } from 'react-router';
import { defilePage, type DefileAnime, type MediaSort } from '../anilist/client';
import { franchiseSummary, franchiseTitle, getFranchise, getMangaWork, type FranchisePart } from '../anilist/franchise';
import { DEFAULT_COVER, formatLabel } from '../anilist/map';
import { useSession } from '../backend/context';
import { GENRES, genreLabel } from '../domain/genres';
import { isJojoTitle } from '../domain/jojo';
import { isOpenManga, openMangaAmong } from '../domain/manga';
import type { Member } from '../types';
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

/** Une partie de JoJo, présentée comme un anime du défilé (une partie manga : son manga). */
function partAnime(p: FranchisePart, from: DefileAnime): DefileAnime {
  if (p.manga) return { ...from, id: p.rootId, type: 'MANGA', title: p.title, image: DEFAULT_COVER, banner: null, format: 'MANGA', year: null, score: null, isSequel: false };
  const first = p.seasons[0];
  return { ...from, id: p.rootId, title: p.title, image: first.image, banner: null, format: first.format, year: first.year, score: null, isSequel: false };
}

/**
 * Ce qu'on a déjà, pour passer un anime sans l'afficher : un top ou des personnages (choisis ou
 * gagnés en duel) sur l'anime, l'une de ses saisons ou son manga ; ou l'anime déjà fait ou passé.
 * Un personnage qu'on a ailleurs (Jotaro dans la partie 3 de JoJo, Naruto pour Boruto) ne fait pas
 * passer une autre œuvre : il y est seulement marqué « Déjà à vous ». Chaque œuvre du défilé le lit
 * à son arrivée : ce qu'on choisit ensuite dans la même œuvre ne la fait pas passer.
 */
interface Mine {
  hasWork: (id: number) => boolean;
}

interface StageProps {
  memberById: Map<string, Member>;
  meId: string;
  mine: Mine;
  /** Top enregistré : les œuvres faites. */
  onDone: (works: number[]) => void;
  /** « Passer » (retenu d'une visite à l'autre). */
  onSkip: (works: number[]) => void;
  /** Déjà fait : passé tout seul (pas retenu, recalculé à chaque visite). */
  onAlready: (works: number[]) => void;
}

/** Œuvre déjà faite (ou en cours de vérification) : rien à afficher, l'œuvre suivante arrive. */
function Checking({ already }: { already: boolean }) {
  return <SkeletonGrid count={8} label={already ? 'Déjà dans vos tops : œuvre suivante…' : 'Chargement des personnages…'} />;
}

/**
 * Manga ouvert (JoJo parties 8 et 9, Gantz) : son top se fait sur le manga, avec les personnages des
 * anime qui l'adaptent.
 */
function MangaStage({ mangaId, memberById, meId, mine, onDone, onSkip, onAlready }: StageProps & { mangaId: number }) {
  const [start] = useState(mine);
  const work = useData(() => getMangaWork(mangaId), [mangaId], { live: false });
  const chars = useFranchiseCharacters(work.data);
  const seasons = work.data?.seasons ?? [];
  const manga = seasons.find((s) => s.id === mangaId);
  const french = useFrenchTitles([{ id: mangaId, type: 'MANGA' }]);
  const already = Boolean(work.data) && seasons.some((s) => start.hasWork(s.id));
  useEffect(() => {
    if (already) onAlready([mangaId]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [already]);
  if (already || (!work.error && !chars.error && !chars.ready)) return <Checking already={already} />;
  const title = work.data?.title ?? french({ id: mangaId, type: 'MANGA', title: manga?.title ?? 'Manga' });
  const anime = seasons.filter((s) => s.id !== mangaId);
  const ref = { id: mangaId, type: 'MANGA' as const, title, image: manga?.image ?? DEFAULT_COVER };
  return (
    <PickStage
      work={ref}
      href={`/manga/${mangaId}`}
      eyebrow={[work.data?.title ? 'JoJo, partie par partie · manga' : 'Manga', anime.length ? 'avec l’anime' : null].filter(Boolean).join(' · ')}
      meta={[manga?.year, formatLabel(manga?.format ?? null)].filter(Boolean).join(' · ')}
      backdrop={ref.image}
      chars={chars}
      error={work.error}
      onRetry={work.reload}
      memberById={memberById}
      meId={meId}
      thisWork="ce manga"
      source="AniList"
      onDone={() => onDone([mangaId])}
      onSkip={() => onSkip([mangaId])}
    />
  );
}

/** Un anime du défilé : l'anime complet (saisons réunies, manga) et la grille de ses personnages. */
function Stage({ anime, title, ...props }: StageProps & { anime: DefileAnime; title: string }) {
  const { memberById, meId, mine, onDone, onSkip, onAlready } = props;
  const [start] = useState(mine);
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
  const sources = franchise.data?.sources ?? [];
  // Gantz : le top se fait sur le manga.
  const toManga = openMangaAmong(sources.map((s) => s.id));
  // Personnages des saisons et du manga d'origine.
  const chars = useFranchiseCharacters(toManga ? undefined : franchise.data);
  const summary = franchiseSummary({ seasons, sources, complete: franchise.data?.complete });

  // Déjà fait : un top ou des personnages sur l'une de ses saisons ou sur son manga.
  const works = [rootId, ...seasons.map((s) => s.id), ...sources.map((s) => s.id)].filter((id) => id !== anime.id);
  const already = !toManga && Boolean(franchise.data) && works.some((id) => start.hasWork(id));
  useEffect(() => {
    if (already) onAlready([anime.id, rootId]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [already]);

  if (toManga) return <MangaStage {...props} mangaId={toManga.id} onDone={(w) => onDone([anime.id, ...w])} onSkip={(w) => onSkip([anime.id, ...w])} onAlready={(w) => onAlready([anime.id, ...w])} />;
  if (already || (!franchise.error && !chars.error && !chars.ready)) return <Checking already={already} />;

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
  const [pageCount, setPageCount] = useState(1);
  const [skipped, setSkipped] = useState<number[]>(() => readJson<number[]>(`passes:${me.id}`, []));
  const [done, setDone] = useState<number[]>([]);
  /** Nombre d'anime faits (un anime peut ajouter deux identifiants : la saison listée et la première). */
  const [doneCount, setDoneCount] = useState(0);
  /** Anime passés tout seuls (déjà faits) pendant cette visite. */
  const [already, setAlready] = useState<number[]>([]);
  const announce = useRef<HTMLParagraphElement>(null);

  const pages = useData(() => Promise.all(Array.from({ length: pageCount }, (_, i) => defilePage({ page: i + 1, sort, genre }))), [pageCount, sort, genre], { live: false });
  const anime = (pages.data ?? []).flatMap((p) => p.items);
  const hasNext = pages.data?.[pages.data.length - 1]?.hasNext ?? false;
  const french = useFrenchTitles(anime);
  // Mes œuvres : un top, ou des personnages (choisis ou gagnés en duel).
  const tops = useData(async () => {
    const [list, claims] = await Promise.all([backend.topsOf(me.id), backend.claimsOf(me.id)]);
    return { works: new Set([...list.map((t) => t.animeId), ...claims.map((c) => c.animeId)]) };
  }, [backend, me.id]);

  // JoJo : toutes ses parties passent à la suite, à la place de la première œuvre JoJo de la liste
  // (quelle que soit la saison) ; les autres saisons de JoJo venues de la liste sont retirées.
  const handled = (id: number) => skipped.includes(id) || done.includes(id) || already.includes(id) || Boolean(tops.data?.works.has(id));
  const mine: Mine = { hasWork: handled };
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
          {(() => {
            const props: StageProps = {
              memberById,
              meId: me.id,
              mine,
              onDone: (ids) => {
                setDone((d) => [...d, ...ids]);
                setDoneCount((n) => n + 1);
                advance();
              },
              onSkip: (ids) => {
                const next = [...skipped, ...ids].slice(-500);
                setSkipped(next);
                writeJson(`passes:${me.id}`, next);
                advance();
              },
              onAlready: (ids) => setAlready((a) => [...a, ...ids]),
            };
            return isOpenManga(current.id) ? <MangaStage key={current.id} mangaId={current.id} {...props} /> : <Stage key={current.id} anime={current} title={french(current)} {...props} />;
          })()}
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
