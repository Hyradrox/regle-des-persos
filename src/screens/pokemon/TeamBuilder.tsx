/**
 * Équipe Pokémon d'un jeu : 6 Pokémon (ni légendaires ni fabuleux), 1 légendaire et 1 fabuleux.
 * Un Pokémon n'a qu'un seul dresseur par jeu : pour l'avoir, il faut le gagner en duel. Les règles
 * sont vérifiées par la base (supabase/schema.sql) et le mode démo.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { freePokemonRank, LEGENDARY_RANK, MYTHICAL_RANK, slotLabel, spriteUrl, TEAM_SIZE } from '../../domain/pokemon';
import { errorMessage, lockedCharacters } from '../../domain/rules';
import { decodePokemonClaim } from '../../domain/universe';
import { gamePools, matchesPokemon, pokemonCharacterRef, pokemonGameRef, type PokemonData, type PokemonGame, type PokemonSpecies } from '../../pokemon';
import type { Claim } from '../../types';
import { Avatar, ErrorBox, MemberName, SkeletonGrid } from '../../ui/components/basics';
import { useConfirm, useToast } from '../../ui/components/feedback';
import { useData } from '../../ui/useData';

type Tab = 'equipe' | 'legendaires' | 'fabuleux';
const PAGE = 120;
const dexNumber = (id: number) => `n°${String(id).padStart(3, '0')}`;

/** Une place de l'équipe (vide ou occupée). */
function Slot({ rank, claim, children }: { rank: number; claim: Claim | undefined; children?: React.ReactNode }) {
  const label = rank === LEGENDARY_RANK ? 'Légendaire' : rank === MYTHICAL_RANK ? 'Fabuleux' : `Place ${rank}`;
  return (
    <li className={`team-slot${claim ? '' : ' team-slot-empty'}${rank > TEAM_SIZE ? ' team-slot-special' : ''}`}>
      <span className="team-slot-label">{label}</span>
      {claim ? <img src={claim.characterImage} alt="" width={96} height={96} loading="lazy" /> : <span className="team-slot-hole" aria-hidden="true" />}
      <span className="team-slot-name">{claim ? claim.characterName : 'Libre'}</span>
      {children}
    </li>
  );
}

/** `level` : niveau des titres (2 sur la page du jeu, 3 dans le défilé, sous le titre du jeu). */
export function TeamBuilder({ game, data, level = 2 }: { game: PokemonGame; data: PokemonData; level?: 2 | 3 }) {
  const H = level === 2 ? 'h2' : 'h3';
  const Hsub = level === 2 ? 'h3' : 'h4';
  const { backend, me, memberById } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const work = pokemonGameRef(game);
  const [tab, setTab] = useState<Tab>('equipe');
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const board = useData(
    async () => {
      const [claims, tops, duels] = await Promise.all([backend.claimsForAnime(work.id), backend.topsOf(me.id), backend.listDuels()]);
      return { claims, hasTeam: tops.some((t) => t.animeId === work.id), locked: lockedCharacters(duels) };
    },
    [backend, work.id, me.id],
    { poll: 30_000 },
  );

  if (board.error) return <ErrorBox error={board.error} onRetry={board.reload} />;
  if (!board.data) return <SkeletonGrid count={8} label="Chargement de l’équipe…" />;
  const { claims, hasTeam, locked } = board.data;
  const pools = gamePools(data, game);
  const bySpecies = new Map(claims.map((c) => [decodePokemonClaim(c.characterId).species, c]));
  const mine = claims.filter((c) => c.ownerId === me.id);
  const at = (rank: number) => mine.find((c) => c.rank === rank);
  const reserve = mine.filter((c) => c.rank === null);
  const taken = mine.map((c) => c.rank);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
      board.reload();
    }
  };

  const take = (s: PokemonSpecies) =>
    run(async () => {
      // Première prise dans ce jeu : l'équipe est créée (toujours 6 places, plus les deux spéciales).
      if (!hasTeam) await backend.setTopSize(work, 6);
      await backend.claimCharacter(work, pokemonCharacterRef(game, s), null);
    }, s.kind === 'legendaire' ? `${s.name} est votre légendaire !` : s.kind === 'fabuleux' ? `${s.name} est votre fabuleux !` : `${s.name} rejoint votre équipe !`);

  const release = async (c: Claim) => {
    if (!(await confirm({ title: `Relâcher ${c.characterName} ?`, message: 'Il redeviendra libre dans ce jeu : n’importe qui pourra le prendre.', confirmLabel: 'Relâcher', danger: true }))) return;
    await run(() => backend.releaseCharacter(c.characterId), `${c.characterName} est relâché.`);
  };

  const list = tab === 'legendaires' ? pools.legendaries : tab === 'fabuleux' ? pools.mythicals : pools.team;
  const shown = list.filter((s) => matchesPokemon(s, filter));
  const teamCount = [1, 2, 3, 4, 5, 6].filter((r) => at(r)).length;
  const others = new Map<string, Claim[]>();
  for (const c of claims) if (c.ownerId !== me.id) others.set(c.ownerId, [...(others.get(c.ownerId) ?? []), c]);

  return (
    <div className="stack">
      <section className="card stack" aria-labelledby="team-title">
        <H id="team-title" className="card-title">
          Mon équipe <span className="muted small">({teamCount}/6{at(LEGENDARY_RANK) ? ' + légendaire' : ''}{at(MYTHICAL_RANK) ? ' + fabuleux' : ''})</span>
        </H>
        <ol className="team-slots">
          {[1, 2, 3, 4, 5, 6, LEGENDARY_RANK, MYTHICAL_RANK].map((r) => {
            const c = at(r);
            return (
              <Slot key={r} rank={r} claim={c}>
                {c ? (
                  <span className="team-slot-actions">
                    {r <= TEAM_SIZE ? (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || r === 1} onClick={() => void run(() => backend.moveCharacter(c.characterId, r - 1))} aria-label={`Monter ${c.characterName}`}>
                          ←
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || r === TEAM_SIZE} onClick={() => void run(() => backend.moveCharacter(c.characterId, r + 1))} aria-label={`Descendre ${c.characterName}`}>
                          →
                        </button>
                      </>
                    ) : null}
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy || locked.has(c.characterId)} onClick={() => void release(c)}>
                      Relâcher<span className="sr-only"> {c.characterName}</span>
                    </button>
                  </span>
                ) : null}
              </Slot>
            );
          })}
        </ol>
        {reserve.length ? (
          <div className="stack">
            <Hsub className="small-title">Gagnés en duel, en réserve</Hsub>
            <ul className="plain-list">
              {reserve.map((c) => {
                const free = freePokemonRank(decodePokemonClaim(c.characterId).species, taken);
                return (
                  <li key={c.characterId} className="slot">
                    <img src={c.characterImage} alt="" width={44} height={44} />
                    <span className="slot-name">{c.characterName}</span>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !free} onClick={() => free && void run(() => backend.moveCharacter(c.characterId, free))}>
                      {free ? `Placer (${slotLabel(free)})` : 'Place prise'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="stack" aria-labelledby="pick-title">
        <H id="pick-title">Choisir des Pokémon</H>
        <div className="list-picker" role="group" aria-label="Pokémon proposés">
          {(
            [
              ['equipe', `Pokémon du jeu (${pools.team.length})`],
              ['legendaires', `Légendaires (${pools.legendaries.length})`],
              ['fabuleux', `Fabuleux (${pools.mythicals.length})`],
            ] as [Tab, string][]
          ).map(([t, label]) => (
            <button
              key={t}
              type="button"
              className={`chip-btn${tab === t ? ' on' : ''}`}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setLimit(PAGE);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="field field-search">
          <label htmlFor="poke-filter">Chercher (nom ou numéro)</label>
          <input id="poke-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} maxLength={40} placeholder="Pikachu, 25…" />
        </div>
        {shown.length ? (
          <ul className="poke-grid">
            {shown.slice(0, limit).map((s) => {
              const claim = bySpecies.get(s.id);
              const owner = claim ? memberById.get(claim.ownerId) : undefined;
              const isMine = claim?.ownerId === me.id;
              const room = freePokemonRank(s.id, taken) !== null;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`poke-tile${claim ? ' taken' : ''}${isMine ? ' mine' : ''}`}
                    style={claim ? ({ '--member': owner?.color ?? '#888' } as React.CSSProperties) : undefined}
                    disabled={busy || Boolean(claim) || !room}
                    onClick={() => void take(s)}
                  >
                    <img src={spriteUrl(s.id)} alt="" width={72} height={72} loading="lazy" />
                    {/* Espaces entre les textes : nom lu « Pikachu n°025 À Sam ». */}
                    <span className="poke-name">{s.name}</span>{' '}
                    <span className="poke-num">{dexNumber(s.id)}</span>{' '}
                    <span className="poke-state">
                      {claim ? (
                        isMine ? (
                          `À vous (${slotLabel(claim.rank)})`
                        ) : (
                          <>
                            À <MemberName member={owner} />
                          </>
                        )
                      ) : room ? (
                        <span className="sr-only">Prendre</span>
                      ) : s.kind === 'normal' ? (
                        'Équipe complète'
                      ) : (
                        'Place prise'
                      )}
                    </span>
                  </button>
                  {claim && !isMine ? (
                    <Link className="poke-duel" to={`/duels/nouveau?adversaire=${claim.ownerId}&cible=${claim.characterId}`}>
                      Défier<span className="sr-only"> pour {s.name}</span>
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">Aucun Pokémon ne correspond.</p>
        )}
        {shown.length > limit ? (
          <p className="center">
            <button type="button" className="btn btn-secondary" onClick={() => setLimit((n) => n + PAGE)}>
              Voir plus de Pokémon ({shown.length - limit} autres)
            </button>
          </p>
        ) : null}
      </section>

      {others.size ? (
        <section className="card stack" aria-labelledby="family-teams-title">
          <H id="family-teams-title" className="card-title">
            Les équipes de la famille
          </H>
          <ul className="family-tops">
            {[...others.entries()].map(([owner, list]) => (
              <li key={owner}>
                <Link to={`/membre/${owner}`} className="family-top-owner">
                  <Avatar member={memberById.get(owner)} size={28} /> <MemberName member={memberById.get(owner)} />
                </Link>
                <ol className="inline-rank">
                  {list
                    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
                    .map((c) => (
                      <li key={c.characterId}>
                        <img src={spriteUrl(decodePokemonClaim(c.characterId).species)} alt="" width={36} height={36} />
                        <span>
                          {slotLabel(c.rank)} : {c.characterName}
                        </span>
                      </li>
                    ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
