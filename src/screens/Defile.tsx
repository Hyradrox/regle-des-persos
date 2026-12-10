/**
 * Défilé : les anime passent un par un, toutes saisons réunies (« anime complet ») avec tous leurs
 * personnages. On touche ses préférés dans l'ordre ; dès que le top est complet, il est enregistré
 * et l'anime suivant arrive tout seul. Les anime déjà traités ou passés ne reviennent pas.
 * Les plus populaires d'abord ; seul un membre qui en a le droit (profiles.can_sort) change l'ordre.
 * JoJo passe partie par partie : toutes ses parties suivent la première œuvre JoJo de la liste.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { defilePage, type DefileAnime, type MediaSort } from '../anilist/client';
import { franchiseSummary, franchiseTitle, getFranchise, type FranchisePart } from '../anilist/franchise';
import { formatLabel } from '../anilist/map';
import { useSession } from '../backend/context';
import { GENRES, genreLabel } from '../domain/genres';
import { isJojoTitle } from '../domain/jojo';
import { errorMessage, TOP_SIZES } from '../domain/rules';
import type { Member, TopSize } from '../types';
import { EmptyState, ErrorBox, MemberName, PageHeader, SkeletonGrid } from '../ui/components/basics';
import { useToast } from '../ui/components/feedback';
import { useData } from '../ui/useData';
import { useFrenchTitles } from '../ui/useFrench';
import { useFranchiseCharacters } from '../ui/useFranchiseCharacters';

const PREFIX = 'regle-des-persos:defile:';
const AUTO_DELAY_MS = 900;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* stockage indisponible : le réglage ne sera pas retenu */
  }
}

const SORTS: { id: MediaSort; label: string }[] = [
  { id: 'POPULARITY_DESC', label: 'Les plus populaires' },
  { id: 'TRENDING_DESC', label: 'Tendances du moment' },
  { id: 'SCORE_DESC', label: 'Les mieux notés' },
];
const DEFAULT_SORT: MediaSort = 'POPULARITY_DESC';
const ROLE: Record<string, string> = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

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

/** Un anime du défilé : choix des personnages, enregistrement automatique quand le top est plein. */
function Stage({ anime, title, size, memberById, meId, isHandled, onDone, onSkip }: StageProps) {
  const { backend } = useSession();
  const toast = useToast();
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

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
  const ids = chars.characters.map((c) => c.id);
  const claims = useData(async () => new Map((await backend.claimsForCharacters(ids)).map((c) => [c.characterId, c])), [ids.join(',')]);

  // Une saison dont l'anime complet est déjà traité : on passe tout de suite.
  const duplicate = Boolean(franchise.data && rootId !== anime.id && isHandled(rootId));
  useEffect(() => {
    if (duplicate) onSkip([anime.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplicate]);

  const ref = { id: rootId, type: 'ANIME' as const, title: displayTitle, image: root?.image ?? anime.image };
  const characters = chars.characters;
  const shown = filter.trim() ? characters.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())) : characters;
  const free = characters.filter((c) => !claims.data?.has(c.id));

  const save = async (selection: number[]) => {
    window.clearTimeout(timer.current);
    if (busy) return;
    setBusy(true);
    try {
      await backend.setTopSize(ref, size);
      let saved = 0;
      for (const [i, id] of selection.entries()) {
        const c = characters.find((x) => x.id === id);
        if (!c) continue;
        try {
          await backend.claimCharacter(ref, { id: c.id, name: c.name, image: c.image }, i + 1);
          saved += 1;
        } catch (e) {
          toast(`${c.name} : ${errorMessage(e)}`);
        }
      }
      toast(saved ? `Top ${size} enregistré pour ${displayTitle} (${saved} perso${saved > 1 ? 's' : ''}).` : `Aucun personnage enregistré pour ${displayTitle}.`);
      onDone([anime.id, rootId]);
    } catch (e) {
      toast(errorMessage(e));
      setBusy(false);
    }
  };

  const toggle = (id: number) => {
    if (busy) return;
    window.clearTimeout(timer.current);
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < size ? [...picked, id] : picked;
    setPicked(next);
    // Top complet : enregistrement automatique, puis anime suivant.
    if (next.length === size && !picked.includes(id)) timer.current = window.setTimeout(() => void save(next), AUTO_DELAY_MS);
  };

  const meta = [formatLabel(anime.format), anime.year, ...anime.genres.slice(0, 3).map(genreLabel)].filter(Boolean).join(' · ');
  const full = picked.length === size;

  return (
    <section className="stage" aria-labelledby="stage-title">
      <div className="stage-hero">
        <img className="stage-backdrop" src={anime.banner ?? anime.image} alt="" />
        <img className="stage-cover" src={ref.image} alt="" width={96} height={136} />
        <div className="stage-info">
          <p className="eyebrow">
            {[isPart ? `JoJo, partie par partie · ${seasons.length > 1 ? `${seasons.length} saisons réunies` : '1 saison'}` : summary.seasons ? `Anime complet · ${summary.seasons}` : 'Anime', summary.manga].filter(Boolean).join(' · ')}
          </p>
          <h2 id="stage-title" className="stage-title">
            <Link to={`/anime/${rootId}`}>{displayTitle}</Link>
          </h2>
          {meta ? <p className="stage-meta">{meta}</p> : null}
        </div>
      </div>

      {seasons.length > 1 || sources.length ? (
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
      ) : null}

      <div className="pick-progress" aria-live="polite">
        <span className="pick-dots" aria-hidden="true">
          {Array.from({ length: size }, (_, i) => (
            <span key={i} className={i < picked.length ? 'dot-on' : undefined} />
          ))}
        </span>
        <span>{full ? (busy ? 'Enregistrement…' : 'Top complet : enregistrement…') : size === 1 ? 'Touchez votre préféré.' : `Touchez vos ${size} préférés, dans l’ordre (${picked.length}/${size}).`}</span>
      </div>

      {franchise.error || chars.error ? (
        <ErrorBox error={franchise.error ?? chars.error} onRetry={franchise.error ? franchise.reload : chars.reload} />
      ) : !chars.ready || !claims.data ? (
        <SkeletonGrid count={8} />
      ) : characters.length ? (
        <>
          {characters.length > 18 ? (
            <div className="field field-search">
              <label htmlFor="defile-filter" className="sr-only">
                Chercher un personnage
              </label>
              <input id="defile-filter" type="search" placeholder={`Chercher parmi ${characters.length} personnages…`} value={filter} onChange={(e) => setFilter(e.target.value)} maxLength={60} />
            </div>
          ) : null}
          <ul className="defile-grid">
            {shown.map((c) => {
              const claim = claims.data?.get(c.id);
              const rank = picked.indexOf(c.id) + 1;
              const owner = claim ? memberById.get(claim.ownerId) : undefined;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`pick-tile${rank ? ' on' : ''}${claim ? ' taken' : ''}`}
                    aria-pressed={claim ? undefined : rank > 0}
                    disabled={Boolean(claim) || busy}
                    style={claim ? ({ '--member': owner?.color ?? '#888' } as React.CSSProperties) : undefined}
                    onClick={() => toggle(c.id)}
                  >
                    <img src={c.image} alt="" width={150} height={200} loading="lazy" />
                    {rank ? <span className="rank-badge pick-rank">{rank}</span> : null}
                    <span className="pick-tile-text">
                      <span className="pick-tile-name">{c.name}</span>
                      <span className="pick-tile-meta">
                        {claim ? (
                          claim.ownerId === meId ? (
                            'Déjà à vous'
                          ) : (
                            <>
                              À <MemberName member={owner} />
                            </>
                          )
                        ) : c.role ? (
                          ROLE[c.role]
                        ) : (
                          ''
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {chars.moreError ? <ErrorBox error={chars.moreError} /> : null}
          {chars.hasMore || incomplete ? (
            <p className="center">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={chars.loadingMore || (allSeasons && incomplete)}
                onClick={() => (chars.hasMore ? void chars.loadMore() : setAllSeasons(true))}
              >
                {chars.loadingMore ? 'Chargement…' : allSeasons && incomplete ? 'Recherche des autres saisons…' : chars.hasMore ? 'Plus de personnages' : 'Plus de personnages (autres saisons)'}
              </button>
            </p>
          ) : null}
        </>
      ) : (
        <p className="muted">AniList ne liste aucun personnage pour cet anime.</p>
      )}
      {chars.ready && !free.length && characters.length ? <p className="notice">Tous ces personnages sont déjà pris : passez à l’anime suivant (ou défiez leurs propriétaires !).</p> : null}

      <div className="button-row stage-actions">
        <button type="button" className="btn btn-primary" disabled={busy || !picked.length} onClick={() => void save(picked)}>
          {full ? 'Enregistrer maintenant' : `Valider${picked.length ? ` (${picked.length})` : ''}`}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onSkip([anime.id, rootId])}>
          Passer cet anime
        </button>
      </div>
    </section>
  );
}

export default function Defile() {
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
        <fieldset className="segmented segmented-compact">
          <legend className="sr-only">Taille de mon top pour chaque anime</legend>
          {TOP_SIZES.map((s) => (
            <span key={s} className="segment">
              <input
                type="radio"
                name="defile-size"
                id={`defile-${s}`}
                checked={size === s}
                onChange={() => {
                  setSize(s);
                  writeJson('taille', s);
                }}
              />
              <label htmlFor={`defile-${s}`}>Top {s}</label>
            </span>
          ))}
        </fieldset>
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
