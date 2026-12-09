/** Accueil : ce qui attend une action, ses chiffres, l'activité de la famille. */
import { Link, useNavigate } from 'react-router';
import { useState } from 'react';
import { useSession } from '../backend/context';
import { gameById } from '../domain/games';
import { duelActions } from '../domain/rules';
import type { Claim, Duel } from '../types';
import { Avatar, ErrorBox, Loading, MemberName, PageHeader, plural } from '../ui/components/basics';
import { useData } from '../ui/useData';

type Activity = { at: string; kind: 'claim'; claim: Claim } | { at: string; kind: 'duel'; duel: Duel };

export default function Home() {
  const { backend, me, self, memberById } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const data = useData(
    async () => {
      const [duels, mine, recent, library] = await Promise.all([backend.listDuels(), backend.claimsOf(me.id), backend.recentClaims(12), backend.libraryOf(me.id)]);
      return { duels, mine, recent, library };
    },
    [backend, me.id],
    { poll: 60_000 },
  );

  const header = <PageHeader title={`Bonjour ${self?.displayName ?? ''}`.trim()} subtitle="Choisissez vos personnages préférés avant les autres, classez vos œuvres, et défiez la famille." />;
  if (data.error) return (
    <>
      {header}
      <ErrorBox error={data.error} onRetry={data.reload} />
    </>
  );
  if (!data.data) return (
    <>
      {header}
      <Loading />
    </>
  );
  const { duels, mine, recent, library } = data.data;
  const todo = duels.filter((d) => duelActions(d, me.id).length > 0 && !(d.status === 'propose' && d.challengerId === me.id));
  const waiting = duels.filter((d) => d.challengerId === me.id && d.status === 'propose');
  const activity: Activity[] = [
    ...recent.map((c) => ({ at: c.acquiredAt, kind: 'claim' as const, claim: c })),
    ...duels.filter((d) => d.status === 'termine').slice(0, 8).map((d) => ({ at: d.updatedAt, kind: 'duel' as const, duel: d })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 12);

  return (
    <>
      {header}
      <form
        className="search-hero"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/explorer?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <label htmlFor="home-search" className="sr-only">
          Chercher un anime
        </label>
        <input id="home-search" type="search" placeholder="Chercher un anime (ex. One Piece, Naruto…)" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} />
        <button type="submit" className="btn btn-primary">
          Chercher
        </button>
      </form>

      <div className="play-buttons">
        <Link className="play-btn" to="/defile">
          <span className="play-emoji" aria-hidden="true">
            🎞️
          </span>
          <span>
            <strong>Défilé</strong>
            <span className="small">Les anime passent : choisissez vos persos</span>
          </span>
        </Link>
        <Link className="play-btn" to="/tournoi">
          <span className="play-emoji" aria-hidden="true">
            🏆
          </span>
          <span>
            <strong>Tournoi</strong>
            <span className="small">Votre Top 10 de tous les temps</span>
          </span>
        </Link>
      </div>

      {todo.length ? (
        <section className="card card-accent" aria-labelledby="todo-title">
          <h2 id="todo-title" className="card-title">
            À vous de jouer
          </h2>
          <ul className="plain-list">
            {todo.map((d) => {
              const other = memberById.get(d.challengerId === me.id ? d.opponentId : d.challengerId);
              const label =
                d.status === 'propose' ? 'vous défie' : d.status === 'en_cours' ? `: partie de ${gameById(d.game)?.label ?? '…'} à jouer, puis déclarez le gagnant` : ': résultat à confirmer';
              return (
                <li key={d.id}>
                  <Link to={`/duels/${d.id}`} className="todo-link">
                    <Avatar member={other} size={28} /> <MemberName member={other} /> {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="kpis" aria-label="Mes chiffres">
        <Link className="kpi" to="/tops">
          <span className="kpi-value">{mine.length}</span>
          <span className="kpi-label">{mine.length > 1 ? 'personnages à moi' : 'personnage à moi'}</span>
        </Link>
        <Link className="kpi" to="/liste">
          <span className="kpi-value">{library.filter((e) => e.status === 'termine').length}</span>
          <span className="kpi-label">œuvres vues ou lues</span>
        </Link>
        <Link className="kpi" to="/duels">
          <span className="kpi-value">{duels.filter((d) => d.status === 'termine' && d.winnerId === me.id).length}</span>
          <span className="kpi-label">duels gagnés</span>
        </Link>
      </section>
      {waiting.length ? <p className="small muted">{plural(waiting.length, 'défi envoyé attend', 'défis envoyés attendent')} une réponse.</p> : null}

      {!mine.length ? (
        <section className="card" aria-labelledby="start-title">
          <h2 id="start-title" className="card-title">
            Pour commencer
          </h2>
          <ol className="steps">
            <li>
              Lancez le <Link to="/defile">défilé</Link> (ou <Link to="/explorer">cherchez un anime</Link>) et choisissez votre top 1, 3 ou 5 : ces personnages deviennent à vous, personne d’autre ne peut les prendre.
            </li>
            <li>
              Ensuite, le <Link to="/tournoi">tournoi</Link> les fait s’affronter pour former votre Top 10 de tous les temps.
            </li>
            <li>
              Remplissez vos <Link to="/tops?onglet=top10">tops 10</Link> et <Link to="/liste">votre liste</Link> de ce que vous avez vu ou lu.
            </li>
            <li>
              Un personnage vous plaît mais il est déjà pris ? <Link to="/duels/nouveau">Lancez un duel</Link> !
            </li>
          </ol>
        </section>
      ) : null}

      <section aria-labelledby="activity-title">
        <h2 id="activity-title">Activité de la famille</h2>
        {activity.length ? (
          <ul className="activity">
            {activity.map((a) =>
              a.kind === 'claim' ? (
                <li key={`c${a.claim.characterId}`}>
                  <img src={a.claim.characterImage} alt="" width={40} height={56} loading="lazy" />
                  <span>
                    <MemberName member={memberById.get(a.claim.ownerId)} /> {a.claim.acquiredVia === 'duel' ? 'a gagné' : 'a choisi'} <strong>{a.claim.characterName}</strong> (
                    <Link to={`/anime/${a.claim.animeId}`}>{a.claim.animeTitle}</Link>)
                  </span>
                </li>
              ) : (
                <li key={`d${a.duel.id}`}>
                  <span className="activity-icon" aria-hidden="true">
                    {gameById(a.duel.game)?.emoji ?? '⚔️'}
                  </span>
                  <span>
                    <MemberName member={memberById.get(a.duel.winnerId ?? '')} /> a gagné un duel de {gameById(a.duel.game)?.label} contre{' '}
                    <MemberName member={memberById.get(a.duel.winnerId === a.duel.challengerId ? a.duel.opponentId : a.duel.challengerId)} /> : <Link to={`/duels/${a.duel.id}`}>voir</Link>
                  </span>
                </li>
              ),
            )}
          </ul>
        ) : (
          <p className="muted">Rien pour l’instant. Soyez le premier à choisir un personnage !</p>
        )}
      </section>
    </>
  );
}
