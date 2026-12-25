/**
 * Blocs communs aux pages d'œuvres (anime, manga, jeu vidéo, jeu Pokémon) : ma liste, ajout à un
 * Top 10, top de personnages (anime et jeux).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { errorMessage, firstFreeRank, LIBRARY_STATUSES, lockedCharacters, MAX_TOP_SIZE, rankingAccepts, rankingLabel, RANKING_SIZE, shrinkEffect, statusLabel, TOP_SIZES } from '../../domain/rules';
import type { CharacterNode, Claim, LibraryStatus, MediaRef, RankingKey, TopSize } from '../../types';
import { useData } from '../useData';
import { Avatar, ErrorBox, MemberName, SkeletonGrid } from './basics';
import { useConfirm, useToast } from './feedback';
import { CharacterCard } from './media';

const ROLE: Record<string, string> = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

// ---------------------------------------------------------------------------------------
// Ma liste vu / lu
// ---------------------------------------------------------------------------------------
export function LibraryControl({ media, total }: { media: MediaRef; total: number | null }) {
  const { backend, me } = useSession();
  const toast = useToast();
  const lib = useData(() => backend.libraryOf(me.id), [backend, me.id]);
  const entry = lib.data?.find((e) => e.id === media.id);
  // Avancement : épisodes (anime) ou chapitres (manga) ; rien pour un jeu.
  const unit = media.type === 'ANIME' ? 'épisodes' : media.type === 'MANGA' ? 'chapitres' : null;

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
            {unit ? (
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
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Ajout à un Top 10
// ---------------------------------------------------------------------------------------
export function RankingControl({ media, genres }: { media: MediaRef; genres: string[] }) {
  const { backend, me } = useSession();
  const toast = useToast();
  const lists = useData(() => backend.rankingsOf(me.id), [backend, me.id]);
  // Anime et manga : leur liste, tout confondu, et leurs genres ; jeux : Top 10 jeux ; Pokémon : Top 10 jeux Pokémon.
  const keys: RankingKey[] =
    media.type === 'JEU' ? ['jeux'] : media.type === 'POKEJEU' ? ['pokemon'] : [media.type === 'ANIME' ? 'anime' : 'manga', 'all', ...genres.map((g) => `genre:${g}` as RankingKey)];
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
// Top de personnages (anime, jeu vidéo)
// ---------------------------------------------------------------------------------------

/** Personnages proposés (anime complet ou jeu), chargés par étapes. */
export interface CharacterSource {
  ready: boolean;
  error: unknown;
  reload: () => void;
  characters: CharacterNode[];
  hasMore: boolean;
  loadMore: () => Promise<void>;
  loadingMore: boolean;
  moreError: unknown;
}

export function CharacterTop({ anime, chars, source }: { anime: MediaRef; chars: CharacterSource; source: string }) {
  const { backend, me, memberById } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const characters = chars.characters;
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

  if (chars.error) return <ErrorBox error={chars.error} onRetry={chars.reload} />;
  if (!chars.ready || !board.data) return <SkeletonGrid count={8} label="Chargement des personnages…" />;
  const { animeClaims, byChar, top, locked } = board.data;
  const mine = animeClaims.filter((c) => c.ownerId === me.id);
  const ranked = mine.filter((c) => c.rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const reserve = mine.filter((c) => c.rank === null);
  const size = top?.size ?? 0;
  const free = top ? firstFreeRank(ranked.map((c) => c.rank), size) : null;
  // Prendre un personnage sans top : top 1 ; top complet : il grandit d'une place (jusqu'à 5).
  const nextRank = !top ? 1 : (free ?? (size < MAX_TOP_SIZE ? size + 1 : null));
  const take = (ch: CharacterNode) =>
    run(async () => {
      if (!top) await backend.setTopSize(anime, 1);
      else if (!free) await backend.setTopSize(anime, (size + 1) as TopSize);
      await backend.claimCharacter(anime, { id: ch.id, name: ch.name, image: ch.image }, null);
    }, `${ch.name} est à vous !`);
  const others = new Map<string, Claim[]>();
  for (const c of animeClaims) if (c.ownerId !== me.id && c.rank !== null) others.set(c.ownerId, [...(others.get(c.ownerId) ?? []), c]);
  const shown = filter.trim() ? characters.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())) : characters;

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


  return (
    <>
      <section className="card stack" aria-labelledby="mytop-title">
        <h2 id="mytop-title" className="card-title">
          Mon top personnages
        </h2>
        <fieldset className="segmented segmented-sizes">
          <legend>Taille de mon top pour {anime.type === 'JEU' ? 'ce jeu' : anime.type === 'MANGA' ? 'ce manga' : 'cet anime'}</legend>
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
          <p className="muted">Prenez un personnage ci-dessous : il devient votre n°1. Le top grandit à chaque prise, jusqu’à 5.</p>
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
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy || !nextRank} onClick={() => void take(ch)}>
                      {nextRank ? `Prendre (n°${nextRank})` : 'Top complet'}
                      <span className="sr-only"> {ch.name}</span>
                    </button>
                  )}
                </CharacterCard>
              );
            })}
          </div>
        ) : (
          <p className="muted">{characters.length ? 'Aucun personnage ne correspond.' : `${source} ne liste aucun personnage pour cette œuvre.`}</p>
        )}
        {chars.moreError ? <ErrorBox error={chars.moreError} /> : null}
        {chars.hasMore ? (
          <p className="center">
            <button type="button" className="btn btn-secondary" disabled={chars.loadingMore} onClick={() => void chars.loadMore()}>
              {chars.loadingMore ? 'Chargement…' : 'Plus de personnages'}
            </button>
          </p>
        ) : null}
      </section>
    </>
  );
}

