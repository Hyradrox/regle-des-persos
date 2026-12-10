/**
 * Page d'une œuvre : infos AniList, ma liste vu / lu, ajout à un Top 10 et, pour un anime,
 * le top de personnages (un personnage n'appartient qu'à une seule personne).
 */
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { getMedia } from '../anilist/client';
import { animeOfManga, characterMediaIds, franchiseCharacters, franchiseSummary, getFranchise, mergeCharacters, type Franchise, type FranchisePart } from '../anilist/franchise';
import { frenchInfos, frenchSummary, googleTranslateUrl } from '../anilist/french';
import { formatLabel, mediaStatusLabel } from '../anilist/map';
import { useSession } from '../backend/context';
import { genreLabel } from '../domain/genres';
import { errorMessage, firstFreeRank, LIBRARY_STATUSES, lockedCharacters, rankingAccepts, rankingLabel, RANKING_SIZE, shrinkEffect, statusLabel, TOP_SIZES } from '../domain/rules';
import type { CharacterNode, Claim, LibraryStatus, MediaDetail, MediaRef, MediaType, RankingKey, TopSize } from '../types';
import { Avatar, ErrorBox, Loading, MemberName, PageHeader, SkeletonGrid } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { CharacterCard, mediaPath } from '../ui/components/media';
import { useData } from '../ui/useData';

const ROLE: Record<string, string> = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

// ---------------------------------------------------------------------------------------
// Ma liste vu / lu
// ---------------------------------------------------------------------------------------
function LibraryControl({ media, total }: { media: MediaRef; total: number | null }) {
  const { backend, me } = useSession();
  const toast = useToast();
  const lib = useData(() => backend.libraryOf(me.id), [backend, me.id]);
  const entry = lib.data?.find((e) => e.id === media.id);
  const unit = media.type === 'ANIME' ? 'épisodes' : 'chapitres';

  const save = async (changes: Partial<{ status: LibraryStatus; score: number | null; progress: number | null }>) => {
    try {
      await backend.saveLibrary({ ...media, status: entry?.status ?? 'termine', score: entry?.score ?? null, progress: entry?.progress ?? null, ...changes });
      if (!entry) toast('Ajouté à votre liste.');
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  return (
    <section className="card stack" aria-labelledby="lib-title">
      <h2 id="lib-title" className="card-title">
        Ma liste
      </h2>
      <div className="field-row">
        <div className="field">
          <label htmlFor="lib-status">Statut</label>
          <select
            id="lib-status"
            value={entry?.status ?? ''}
            onChange={async (e) => {
              const v = e.target.value;
              if (!v) {
                try {
                  await backend.removeLibrary(media.id);
                  toast('Retiré de votre liste.');
                } catch (err) {
                  toast(errorMessage(err));
                }
              } else void save({ status: v as LibraryStatus });
            }}
          >
            <option value="">Pas dans ma liste</option>
            {LIBRARY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s, media.type)}
              </option>
            ))}
          </select>
        </div>
        {entry ? (
          <>
            <div className="field">
              <label htmlFor="lib-score">Ma note</label>
              <select id="lib-score" value={entry.score ?? ''} onChange={(e) => void save({ score: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">—</option>
                {Array.from({ length: 11 }, (_, i) => 10 - i).map((n) => (
                  <option key={n} value={n}>
                    {n}/10
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lib-progress">
                {unit === 'épisodes' ? 'Épisodes vus' : 'Chapitres lus'}
                {total ? ` (sur ${total})` : ''}
              </label>
              <input
                id="lib-progress"
                type="number"
                min={0}
                max={100000}
                inputMode="numeric"
                defaultValue={entry.progress ?? ''}
                key={`${entry.updatedAt}`}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const n = v === '' ? null : Math.max(0, Math.min(100000, Math.round(Number(v))));
                  if (n !== entry.progress && (n === null || Number.isFinite(n))) void save({ progress: n });
                }}
              />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Ajout à un Top 10
// ---------------------------------------------------------------------------------------
function RankingControl({ media, genres }: { media: MediaRef; genres: string[] }) {
  const { backend, me } = useSession();
  const toast = useToast();
  const lists = useData(() => backend.rankingsOf(me.id), [backend, me.id]);
  const keys: RankingKey[] = [media.type === 'ANIME' ? 'anime' : 'manga', 'all', ...genres.map((g) => `genre:${g}` as RankingKey)];
  const [key, setKey] = useState<RankingKey>(keys[0]);
  const inLists = keys.filter((k) => lists.data?.[k]?.some((e) => e.id === media.id));

  const add = async () => {
    const current = lists.data?.[key] ?? [];
    if (current.some((e) => e.id === media.id)) return toast('Déjà dans cette liste.');
    if (current.length >= RANKING_SIZE) return toast(`${rankingLabel(key)} est complet : retirez-en un dans « Mes tops ».`);
    if (!rankingAccepts(key, media.type)) return toast('Cette œuvre ne correspond pas à cette liste.');
    try {
      await backend.setRanking(key, [...current, media]);
      toast(`Ajouté à votre ${rankingLabel(key)} (n°${current.length + 1}).`);
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  return (
    <section className="card stack" aria-labelledby="rank-title">
      <h2 id="rank-title" className="card-title">
        Mes tops 10
      </h2>
      {inLists.length ? (
        <ul className="chips">
          {inLists.map((k) => (
            <li key={k} className="chip">
              {rankingLabel(k)} : n°{lists.data?.[k]?.find((e) => e.id === media.id)?.rank}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="field-row">
        <div className="field field-grow">
          <label htmlFor="rank-key">Ajouter à</label>
          <select id="rank-key" value={key} onChange={(e) => setKey(e.target.value as RankingKey)}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {rankingLabel(k)}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void add()} disabled={!lists.data}>
          Ajouter
        </button>
      </div>
      <p className="small muted">
        Pour changer l’ordre : <Link to={`/tops?onglet=top10&liste=${encodeURIComponent(key)}`}>Mes tops</Link>.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Top de personnages (anime)
// ---------------------------------------------------------------------------------------
function CharacterTop({ anime, seasonIds }: { anime: MediaRef; seasonIds: number[] }) {
  const { backend, me, memberById } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [pages, setPages] = useState<CharacterNode[][]>([]);
  const [hasNext, setHasNext] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  // Personnages de l'anime complet (toutes les saisons réunies), 25 par saison et par page.
  const first = useData(() => franchiseCharacters(seasonIds, 1), [seasonIds.join(',')], { live: false });
  const characters = mergeCharacters([first.data?.items ?? [], ...pages]);
  const ids = characters.map((c) => c.id);
  const board = useData(
    async () => {
      const [animeClaims, otherClaims, tops, duels] = await Promise.all([backend.claimsForAnime(anime.id), backend.claimsForCharacters(ids), backend.topsOf(me.id), backend.listDuels()]);
      const byChar = new Map<number, Claim>();
      for (const c of [...animeClaims, ...otherClaims]) byChar.set(c.characterId, c);
      return { animeClaims, byChar, top: tops.find((t) => t.animeId === anime.id) ?? null, locked: lockedCharacters(duels) };
    },
    [backend, anime.id, me.id, ids.join(',')],
    { poll: 30_000 },
  );

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      toast(errorMessage(e));
      board.reload();
    } finally {
      setBusy(false);
    }
  };

  if (first.error) return <ErrorBox error={first.error} onRetry={first.reload} />;
  if (!first.data || !board.data) return <SkeletonGrid count={8} label="Chargement des personnages…" />;
  const { animeClaims, byChar, top, locked } = board.data;
  const mine = animeClaims.filter((c) => c.ownerId === me.id);
  const ranked = mine.filter((c) => c.rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const reserve = mine.filter((c) => c.rank === null);
  const size = top?.size ?? 0;
  const free = top ? firstFreeRank(ranked.map((c) => c.rank), size) : null;
  const others = new Map<string, Claim[]>();
  for (const c of animeClaims) if (c.ownerId !== me.id && c.rank !== null) others.set(c.ownerId, [...(others.get(c.ownerId) ?? []), c]);
  const shown = filter.trim() ? characters.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())) : characters;
  const more = hasNext ?? first.data.hasNext;

  const changeSize = async (s: TopSize) => {
    if (s === size) return;
    const effect = shrinkEffect(mine, s);
    if (effect.release.length || effect.reserve.length) {
      const names = (list: number[]) => list.map((id) => mine.find((c) => c.characterId === id)?.characterName).join(', ');
      const parts = [effect.release.length ? `${names(effect.release)} ${effect.release.length > 1 ? 'seront rendus' : 'sera rendu'} (libre pour les autres)` : '', effect.reserve.length ? `${names(effect.reserve)} (gagné en duel) passera en réserve` : ''].filter(Boolean);
      if (!(await confirm({ title: `Passer à un top ${s} ?`, message: `${parts.join(' ; ')}.`, confirmLabel: `Passer au top ${s}`, danger: effect.release.length > 0 }))) return;
    }
    await run(() => backend.setTopSize(anime, s), `Top ${s} pour ${anime.title}.`);
  };

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await franchiseCharacters(seasonIds, pages.length + 2);
      setPages((p) => [...p, next.items]);
      setHasNext(next.hasNext);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <section className="card stack" aria-labelledby="mytop-title">
        <h2 id="mytop-title" className="card-title">
          Mon top personnages
        </h2>
        <fieldset className="segmented">
          <legend>Taille de mon top pour cet anime</legend>
          {TOP_SIZES.map((s) => (
            <span key={s} className="segment">
              <input type="radio" name="top-size" id={`top-${s}`} checked={size === s} disabled={busy} onChange={() => void changeSize(s)} />
              <label htmlFor={`top-${s}`}>Top {s}</label>
            </span>
          ))}
        </fieldset>
        {top ? (
          <ol className="slots">
            {Array.from({ length: size }, (_, i) => i + 1).map((rank) => {
              const c = ranked.find((x) => x.rank === rank);
              return (
                <li key={rank} className={c ? 'slot' : 'slot slot-empty'}>
                  <span className="rank-badge">{rank}</span>
                  {c ? (
                    <>
                      <img src={c.characterImage} alt="" width={44} height={62} />
                      <span className="slot-name">
                        {c.characterName}
                        {locked.has(c.characterId) ? <span className="tag tag-warn">en jeu</span> : null}
                        {c.acquiredVia === 'duel' ? <span className="tag">gagné en duel</span> : null}
                      </span>
                      <span className="slot-actions">
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || rank === 1} onClick={() => void run(() => backend.moveCharacter(c.characterId, rank - 1))} aria-label={`Monter ${c.characterName}`}>
                          ↑
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || rank === size} onClick={() => void run(() => backend.moveCharacter(c.characterId, rank + 1))} aria-label={`Descendre ${c.characterName}`}>
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy || locked.has(c.characterId)}
                          onClick={async () => {
                            if (await confirm({ title: `Rendre ${c.characterName} ?`, message: c.acquiredVia === 'duel' ? 'Vous l’avez gagné en duel : il redeviendra libre pour toute la famille.' : 'Il redeviendra libre : n’importe qui pourra le prendre.', confirmLabel: 'Rendre', danger: true })) {
                              void run(() => backend.releaseCharacter(c.characterId), `${c.characterName} est de nouveau libre.`);
                            }
                          }}
                        >
                          Rendre<span className="sr-only"> {c.characterName}</span>
                        </button>
                      </span>
                    </>
                  ) : (
                    <span className="muted">Place libre : choisissez un personnage ci-dessous.</span>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="muted">Choisissez la taille de votre top (1, 3 ou 5) pour pouvoir prendre des personnages.</p>
        )}
        {reserve.length ? (
          <div>
            <h3 className="small-title">En réserve (gagnés en duel)</h3>
            <ul className="plain-list">
              {reserve.map((c) => (
                <li key={c.characterId} className="slot">
                  <img src={c.characterImage} alt="" width={44} height={62} />
                  <span className="slot-name">{c.characterName}</span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !free} onClick={() => free && void run(() => backend.moveCharacter(c.characterId, free))}>
                    {free ? `Placer n°${free}` : 'Top complet'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {others.size ? (
        <section className="card stack" aria-labelledby="family-top-title">
          <h2 id="family-top-title" className="card-title">
            Les tops de la famille
          </h2>
          <ul className="family-tops">
            {[...others.entries()].map(([owner, list]) => (
              <li key={owner}>
                <Link to={`/membre/${owner}`} className="family-top-owner">
                  <Avatar member={memberById.get(owner)} size={28} /> <MemberName member={memberById.get(owner)} />
                </Link>
                <ol className="inline-rank">
                  {list
                    .sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9))
                    .map((c) => (
                      <li key={c.characterId}>
                        <img src={c.characterImage} alt="" width={36} height={50} />
                        <span>
                          {c.rank}. {c.characterName}
                        </span>
                      </li>
                    ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="chars-title">
        <h2 id="chars-title">Personnages</h2>
        <div className="field">
          <label htmlFor="char-filter">Filtrer par nom</label>
          <input id="char-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} maxLength={60} />
        </div>
        {shown.length ? (
          <div className="char-grid">
            {shown.map((ch) => {
              const claim = byChar.get(ch.id);
              const owner = claim ? memberById.get(claim.ownerId) : undefined;
              const isMine = claim?.ownerId === me.id;
              return (
                <CharacterCard key={ch.id} image={ch.image} name={ch.name} highlight={claim ? owner?.color ?? '#888' : undefined}>
                  {ch.role ? <span className="char-role">{ROLE[ch.role]}</span> : null}
                  {claim ? (
                    isMine ? (
                      <span className="char-status mine">{claim.animeId === anime.id ? (claim.rank ? `À vous : n°${claim.rank}` : 'À vous (réserve)') : `À vous (${claim.animeTitle})`}</span>
                    ) : (
                      <>
                        <span className="char-status">
                          Pris par <MemberName member={owner} />
                        </span>
                        <Link className="btn btn-secondary btn-sm" to={`/duels/nouveau?adversaire=${claim.ownerId}&cible=${ch.id}`}>
                          Le défier<span className="sr-only"> pour {ch.name}</span>
                        </Link>
                      </>
                    )
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy || !top || !free} onClick={() => void run(() => backend.claimCharacter(anime, { id: ch.id, name: ch.name, image: ch.image }, null), `${ch.name} est à vous !`)}>
                      {!top ? 'Choisissez un top' : free ? `Prendre (n°${free})` : 'Top complet'}
                      <span className="sr-only"> {ch.name}</span>
                    </button>
                  )}
                </CharacterCard>
              );
            })}
          </div>
        ) : (
          <p className="muted">{characters.length ? 'Aucun personnage ne correspond.' : 'AniList ne liste aucun personnage pour cette œuvre.'}</p>
        )}
        {more ? (
          <p className="center">
            <button type="button" className="btn btn-secondary" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? 'Chargement…' : 'Plus de personnages'}
            </button>
          </p>
        ) : null}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------------------

/** JoJo : les parties, chacune avec son propre top. */
function JojoParts({ parts, currentRootId }: { parts: FranchisePart[]; currentRootId: number }) {
  return (
    <nav className="card jojo-parts" aria-labelledby="jojo-parts-title">
      <h2 id="jojo-parts-title" className="card-title">
        JoJo, partie par partie
      </h2>
      <p className="small muted">Chaque partie a ses propres héros : un top par partie. Dans votre profil, ils sont tous réunis sous JoJo.</p>
      <ol className="part-list">
        {parts.map((p) => (
          <li key={p.rootId}>
            {p.rootId === currentRootId ? (
              <span className="part-current" aria-current="page">
                {p.label}
              </span>
            ) : (
              <Link to={`/anime/${p.rootId}`}>{p.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Personnages d'un anime : réunis sur la première saison ; une saison suivante renvoie vers elle. */
function AnimeCharacters({ media, ref_ }: { media: MediaDetail; ref_: MediaRef }) {
  const franchise = useData<Franchise>(() => getFranchise(media.id), [media.id], { live: false });
  if (franchise.error) return <ErrorBox error={franchise.error} onRetry={franchise.reload} />;
  if (!franchise.data) return <SkeletonGrid count={6} label="Recherche des saisons…" />;
  const { rootId, seasons, title, parts } = franchise.data;
  if (rootId !== media.id) {
    const root = seasons.find((s) => s.id === rootId);
    return (
      <>
        <section className="card card-accent stack" aria-labelledby="season-title">
          <h2 id="season-title" className="card-title">
            Personnages
          </h2>
          <p>
            {title
              ? `Cette saison fait partie de ${title} (${seasons.length} saisons). Les personnages se choisissent sur la partie entière, avec ceux de toutes ses saisons.`
              : `Cette saison fait partie d’un anime complet (${seasons.length} saisons et films). Les personnages se choisissent sur l’anime complet, avec ceux de toutes les saisons.`}
          </p>
          <p>
            <Link className="btn btn-primary" to={`/anime/${rootId}`}>
              Choisir mes persos sur {title ?? root?.title ?? 'l’anime complet'}
            </Link>
          </p>
        </section>
        {parts ? <JojoParts parts={parts} currentRootId={rootId} /> : null}
      </>
    );
  }
  const sources = franchise.data.sources ?? [];
  const sum = franchiseSummary(franchise.data);
  const head = sum.seasons ? (title ? `${title} : ${seasons.length} saisons réunies` : `Anime complet : ${sum.seasons} réunis`) : 'Personnages de l’anime';
  return (
    <>
      {parts ? <JojoParts parts={parts} currentRootId={rootId} /> : null}
      {seasons.length > 1 || sources.length ? (
        <details className="card seasons">
          <summary>{[head, sum.manga].filter(Boolean).join(', ')}</summary>
          <ol className="season-list">
            {seasons.map((s) => (
              <li key={s.id}>
                {s.id === media.id ? s.title : <Link to={`/anime/${s.id}`}>{s.title}</Link>}
                <span className="muted">
                  {' '}
                  · {formatLabel(s.format)}
                  {s.year ? ` ${s.year}` : ''}
                </span>
              </li>
            ))}
            {sources.map((s) => (
              <li key={s.id}>
                <Link to={`/manga/${s.id}`}>{s.title}</Link>
                <span className="muted">
                  {' '}
                  · {formatLabel(s.format)}
                  {s.year ? ` ${s.year}` : ''} (ses personnages sont inclus, même ceux des scans)
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {/* Une partie de JoJo est enregistrée sous son titre de partie (regroupement dans les profils). */}
      <CharacterTop anime={title ? { ...ref_, title } : ref_} seasonIds={characterMediaIds(franchise.data)} />
    </>
  );
}

/** Manga : ses personnages se choisissent sur l'anime qui l'adapte (avec ceux du manga). */
function MangaCharacters({ media }: { media: MediaDetail }) {
  const anime = useData(() => animeOfManga(media.id), [media.id], { live: false });
  if (anime.error) return <ErrorBox error={anime.error} onRetry={anime.reload} />;
  if (anime.data === undefined) return <Loading label="Recherche de l’anime…" />;
  const f = anime.data;
  const name = f ? (f.title ?? f.seasons.find((s) => s.id === f.rootId)?.title ?? 'l’anime') : null;
  return (
    <section className="card card-accent stack" aria-labelledby="manga-chars-title">
      <h2 id="manga-chars-title" className="card-title">
        Personnages
      </h2>
      {f ? (
        <>
          <p>Les personnages de ce manga se choisissent sur son anime : ils y sont réunis avec ceux de toutes les saisons, même ceux qu’on ne voit que dans les scans.</p>
          <p>
            <Link className="btn btn-primary" to={`/anime/${f.rootId}`}>
              Choisir mes persos sur {name}
            </Link>
          </p>
        </>
      ) : (
        <p className="muted">Aucun anime n’adapte ce manga sur AniList : ses personnages ne se choisissent pas pour l’instant.</p>
      )}
    </section>
  );
}

function Detail({ media }: { media: MediaDetail }) {
  // Titre et présentation en français (Wikidata, Wikipédia), s'ils existent.
  const fr = useData(
    async () => {
      const info = (await frenchInfos(media.type, [media.id])).get(media.id);
      return { title: info?.title ?? null, summary: info?.article ? await frenchSummary(info.article) : null };
    },
    [media.type, media.id],
    { live: false },
  );
  const title = fr.data?.title ?? media.title;
  const original = [media.title, media.titleRomaji].find((t) => t !== title) ?? null;
  const ref: MediaRef = { id: media.id, type: media.type, title, image: media.image };
  const facts = [
    formatLabel(media.format),
    media.year,
    media.type === 'ANIME' && media.episodes ? `${media.episodes} épisodes` : null,
    media.type === 'MANGA' && media.chapters ? `${media.chapters} chapitres` : null,
    mediaStatusLabel(media.status),
    media.score ? `${media.score} % sur AniList` : null,
  ].filter(Boolean);
  return (
    <>
      <div className="media-hero">
        <img className="media-cover" src={media.image} alt="" width={230} height={325} />
        <div className="stack">
          <PageHeader title={title} subtitle={original ?? undefined} />
          {facts.length ? <p className="muted">{facts.join(' · ')}</p> : null}
          {media.genres.length ? (
            <ul className="chips" aria-label="Genres">
              {media.genres.map((g) => (
                <li key={g} className="chip">
                  <Link to={`/explorer?${media.type === 'MANGA' ? 'type=manga&' : ''}genre=${encodeURIComponent(g)}`}>{genreLabel(g)}</Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="two-cols">
        <LibraryControl media={ref} total={media.type === 'ANIME' ? media.episodes : media.chapters} />
        <RankingControl media={ref} genres={media.genres} />
      </div>
      {fr.data?.summary ? (
        <section className="card" aria-labelledby="presentation-title">
          <h2 id="presentation-title" className="card-title">
            Présentation
          </h2>
          <p>{fr.data.summary.text}</p>
          <p className="small muted">
            Source :{' '}
            <a href={fr.data.summary.url} target="_blank" rel="noopener noreferrer">
              Wikipédia<span className="sr-only"> (nouvel onglet)</span>
            </a>{' '}
            (texte sous licence CC BY-SA 4.0). Il peut présenter l’œuvre d’origine (le manga, la série) plutôt que cette saison.
          </p>
        </section>
      ) : null}
      {media.description ? (
        <details className="card synopsis">
          <summary>{fr.data?.summary ? 'Résumé détaillé (en anglais)' : 'Résumé (en anglais : pas de version française trouvée)'}</summary>
          <p className="pre-line" lang="en">
            {media.description}
          </p>
          <a className="btn btn-secondary btn-sm" href={googleTranslateUrl(media.description)} target="_blank" rel="noopener noreferrer">
            Traduire en français avec Google Traduction<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </details>
      ) : null}
      {media.type === 'ANIME' ? <AnimeCharacters media={media} ref_={ref} /> : <MangaCharacters media={media} />}
    </>
  );
}

export default function MediaPage({ type }: { type: MediaType }) {
  const { id = '' } = useParams();
  const mediaId = Number(id);
  const detail = useData(() => (Number.isInteger(mediaId) && mediaId > 0 ? getMedia(mediaId) : Promise.resolve(null)), [mediaId], { live: false });
  if (detail.error) {
    return (
      <>
        <PageHeader title={type === 'ANIME' ? 'Anime' : 'Manga'} />
        <ErrorBox error={detail.error} onRetry={detail.reload} />
      </>
    );
  }
  // En passant d'une œuvre à l'autre, les données de la précédente restent le temps du chargement :
  // on attend, sinon on comparerait le type de l'ancienne œuvre (anime → manga renverrait à l'anime).
  if (detail.loading || (detail.data && detail.data.id !== mediaId)) return <Loading label="Chargement depuis AniList…" />;
  if (!detail.data) {
    return (
      <>
        <PageHeader title="Œuvre introuvable" />
        <p>Cette œuvre n’existe pas sur AniList, ou elle est réservée aux adultes.</p>
        <Link to="/explorer">Explorer</Link>
      </>
    );
  }
  if (detail.data.type !== type) return <Navigate to={mediaPath(detail.data)} replace />;
  return <Detail key={detail.data.id} media={detail.data} />;
}
