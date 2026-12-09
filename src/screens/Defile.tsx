/**
 * Défilé : les anime passent un par un. On touche ses personnages préférés (l'ordre = le classement) ;
 * dès que le top est complet, il est enregistré et l'anime suivant arrive tout seul.
 * Les anime déjà traités (top choisi) ou passés ne reviennent pas.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { defilePage, type DefileAnime, type MediaSort } from '../anilist/client';
import { formatLabel } from '../anilist/map';
import { useSession } from '../backend/context';
import { GENRES, genreLabel } from '../domain/genres';
import { errorMessage, TOP_SIZES } from '../domain/rules';
import type { Claim, Member, TopSize } from '../types';
import { EmptyState, ErrorBox, Loading, MemberName, PageHeader } from '../ui/components/basics';
import { useToast } from '../ui/components/feedback';
import { useData } from '../ui/useData';
import { useFrenchTitles } from '../ui/useFrench';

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
const ROLE: Record<string, string> = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

interface StageProps {
  anime: DefileAnime;
  title: string;
  size: TopSize;
  claims: Map<number, Claim>;
  memberById: Map<string, Member>;
  meId: string;
  onDone: (id: number) => void;
  onSkip: (id: number) => void;
}

/** Un anime du défilé : choix des personnages, enregistrement automatique quand le top est plein. */
function Stage({ anime, title, size, claims, memberById, meId, onDone, onSkip }: StageProps) {
  const { backend } = useSession();
  const toast = useToast();
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ref = { id: anime.id, type: anime.type, title, image: anime.image };
  const free = anime.characters.filter((c) => !claims.has(c.id));

  const save = async (ids: number[]) => {
    window.clearTimeout(timer.current);
    if (busy) return;
    setBusy(true);
    try {
      await backend.setTopSize(ref, size);
      let saved = 0;
      for (const [i, id] of ids.entries()) {
        const c = anime.characters.find((x) => x.id === id);
        if (!c) continue;
        try {
          await backend.claimCharacter(ref, { id: c.id, name: c.name, image: c.image }, i + 1);
          saved += 1;
        } catch (e) {
          toast(`${c.name} : ${errorMessage(e)}`);
        }
      }
      toast(saved ? `Top ${size} enregistré pour ${title} (${saved} perso${saved > 1 ? 's' : ''}).` : `Aucun personnage enregistré pour ${title}.`);
      onDone(anime.id);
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
      <div className="stage-head">
        <img src={anime.image} alt="" width={90} height={128} />
        <div>
          <h2 id="stage-title" className="stage-title">
            <Link to={`/anime/${anime.id}`}>{title}</Link>
          </h2>
          {meta ? <p className="small muted">{meta}</p> : null}
          <p className="small" aria-live="polite">
            {full ? (busy ? 'Enregistrement…' : 'Top complet : enregistrement…') : `Touchez vos ${size === 1 ? 'préféré' : `${size} préférés, dans l’ordre`} (${picked.length}/${size}).`}
          </p>
        </div>
      </div>
      {anime.characters.length ? (
        <ul className="defile-grid">
          {anime.characters.map((c) => {
            const claim = claims.get(c.id);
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
                  <img src={c.image} alt="" width={120} height={168} loading="lazy" />
                  {rank ? <span className="rank-badge pick-rank">{rank}</span> : null}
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
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">AniList ne liste aucun personnage pour cet anime.</p>
      )}
      {!free.length && anime.characters.length ? <p className="notice">Tous ces personnages sont déjà pris : passez à l’anime suivant (ou défiez leurs propriétaires !).</p> : null}
      <div className="button-row stage-actions">
        <button type="button" className="btn btn-primary" disabled={busy || !picked.length} onClick={() => void save(picked)}>
          {full ? 'Enregistrer maintenant' : `Valider ${picked.length ? `(${picked.length})` : ''}`}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onSkip(anime.id)}>
          Passer cet anime
        </button>
      </div>
    </section>
  );
}

export default function Defile() {
  const { backend, me, memberById } = useSession();
  const [sort, setSort] = useState<MediaSort>(() => readJson<MediaSort>('tri', 'POPULARITY_DESC'));
  const [genre, setGenre] = useState(() => readJson<string>('genre', ''));
  const [sequels, setSequels] = useState(() => readJson<boolean>('suites', false));
  const [size, setSize] = useState<TopSize>(() => readJson<TopSize>('taille', 3));
  const [pageCount, setPageCount] = useState(1);
  const [skipped, setSkipped] = useState<number[]>(() => readJson<number[]>(`passes:${me.id}`, []));
  const [done, setDone] = useState<number[]>([]);
  const announce = useRef<HTMLParagraphElement>(null);

  const pages = useData(() => Promise.all(Array.from({ length: pageCount }, (_, i) => defilePage({ page: i + 1, sort, genre }))), [pageCount, sort, genre], { live: false });
  const anime = (pages.data ?? []).flatMap((p) => p.items);
  const hasNext = pages.data?.[pages.data.length - 1]?.hasNext ?? false;
  const french = useFrenchTitles(anime);
  const board = useData(
    async () => {
      const ids = anime.flatMap((a) => a.characters.map((c) => c.id));
      const [tops, claims] = await Promise.all([backend.topsOf(me.id), backend.claimsForCharacters(ids)]);
      return { topIds: new Set(tops.map((t) => t.animeId)), claims: new Map(claims.map((c) => [c.characterId, c])) };
    },
    [backend, me.id, anime.map((a) => a.id).join(',')],
  );

  const todo = anime.filter((a) => !skipped.includes(a.id) && !done.includes(a.id) && !board.data?.topIds.has(a.id) && (sequels || !a.isSequel));
  const current = board.data ? todo[0] : undefined;

  /** Après chaque anime : on charge la page suivante avant d'arriver au bout. */
  const advance = (remainingAfter: number) => {
    if (remainingAfter < 3 && hasNext && !pages.loading) setPageCount((n) => n + 1);
    window.setTimeout(() => announce.current?.focus(), 50);
  };
  const resetList = () => setPageCount(1);

  const header = (
    <PageHeader title="Défilé" subtitle="Touchez vos persos préférés : l’anime suivant arrive tout seul.">
      <details className="card defile-settings">
        <summary>Réglages du défilé</summary>
        <div className="filters">
          <div className="field">
            <label htmlFor="defile-sort">Ordre</label>
            <select
              id="defile-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as MediaSort);
                writeJson('tri', e.target.value);
                resetList();
              }}
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="defile-genre">Genre</label>
            <select
              id="defile-genre"
              value={genre}
              onChange={(e) => {
                setGenre(e.target.value);
                writeJson('genre', e.target.value);
                resetList();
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
          <div className="check-row">
            <input
              id="defile-sequels"
              type="checkbox"
              checked={sequels}
              onChange={(e) => {
                setSequels(e.target.checked);
                writeJson('suites', e.target.checked);
              }}
            />
            <label htmlFor="defile-sequels">Montrer aussi les saisons suivantes</label>
          </div>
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
      </details>
      <fieldset className="segmented">
        <legend>Taille de mon top pour chaque anime</legend>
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
    </PageHeader>
  );

  if (pages.error) return (
    <>
      {header}
      <ErrorBox error={pages.error} onRetry={pages.reload} />
    </>
  );
  if (board.error) return (
    <>
      {header}
      <ErrorBox error={board.error} onRetry={board.reload} />
    </>
  );
  if (!pages.data || !board.data) return (
    <>
      {header}
      <Loading label="Préparation du défilé…" />
    </>
  );

  return (
    <>
      {header}
      <p className="sr-only" tabIndex={-1} ref={announce} aria-live="polite">
        {current ? `Anime suivant : ${french(current)}` : ''}
      </p>
      {current ? (
        <>
          <p className="small muted defile-count">
            {done.length ? `${done.length} anime fait${done.length > 1 ? 's' : ''} pendant ce défilé · ` : ''}
            encore {todo.length}
            {hasNext ? '+' : ''} à venir
          </p>
          <Stage
            key={current.id}
            anime={current}
            title={french(current)}
            size={size}
            claims={board.data.claims}
            memberById={memberById}
            meId={me.id}
            onDone={(id) => {
              setDone((d) => [...d, id]);
              advance(todo.length - 1);
            }}
            onSkip={(id) => {
              const next = [...skipped, id].slice(-500);
              setSkipped(next);
              writeJson(`passes:${me.id}`, next);
              advance(todo.length - 1);
            }}
          />
        </>
      ) : pages.loading ? (
        <Loading label="Anime suivants…" />
      ) : hasNext ? (
        <EmptyState action={<button type="button" className="btn btn-primary" onClick={() => setPageCount((n) => n + 1)}>Charger la suite</button>}>Vous avez traité tous les anime chargés.</EmptyState>
      ) : (
        <EmptyState action={<Link className="btn btn-primary" to="/tournoi">Lancer le tournoi</Link>}>Plus aucun anime dans cette liste. Changez l’ordre ou le genre dans les réglages, ou passez au tournoi.</EmptyState>
      )}
      {done.length ? (
        <p className="center">
          <Link to="/tournoi">Fini de choisir ? Lancez le tournoi pour votre Top 10 de tous les temps →</Link>
        </p>
      ) : null}
    </>
  );
}
