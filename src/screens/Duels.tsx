/** Duels : à jouer, en attente, historique, classement de la famille. */
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { gameById } from '../domain/games';
import { duelActions, duelStatusLabel, isActive } from '../domain/rules';
import type { Duel, Member } from '../types';
import { Avatar, EmptyState, ErrorBox, Loading, MemberName, PageHeader } from '../ui/components/basics';
import { useData } from '../ui/useData';
import { universeOf } from '../domain/universe';
import { useUniverse } from '../ui/universe';

export function DuelCard({ duel, memberById }: { duel: Duel; memberById: Map<string, Member> }) {
  const a = memberById.get(duel.challengerId);
  const b = memberById.get(duel.opponentId);
  const game = gameById(duel.game);
  return (
    <Link to={`/duels/${duel.id}`} className="duel-card">
      <span className="duel-side">
        <img src={duel.challengerCharacter.image} alt="" width={48} height={67} loading="lazy" />
        <span>
          <MemberName member={a} />
          <span className="small">{duel.challengerCharacter.name}</span>
        </span>
      </span>
      <span className="duel-vs" aria-hidden="true">
        {game?.emoji ?? 'VS'}
      </span>
      <span className="duel-side duel-side-b">
        <span>
          <MemberName member={b} />
          <span className="small">{duel.opponentCharacter.name}</span>
        </span>
        <img src={duel.opponentCharacter.image} alt="" width={48} height={67} loading="lazy" />
      </span>
      <span className={`duel-status status-${duel.status}`}>
        {duel.status === 'termine' ? (
          <>
            🏆 <MemberName member={memberById.get(duel.winnerId ?? '')} /> a gagné
          </>
        ) : (
          duelStatusLabel(duel.status)
        )}
        {game ? ` · ${game.label}` : ''}
      </span>
    </Link>
  );
}

export function duelRecord(duels: Duel[], memberId: string): { wins: number; losses: number } {
  const done = duels.filter((d) => d.status === 'termine' && (d.challengerId === memberId || d.opponentId === memberId));
  const wins = done.filter((d) => d.winnerId === memberId).length;
  return { wins, losses: done.length - wins };
}

export default function Duels() {
  const { backend, me, members, memberById } = useSession();
  const { universe } = useUniverse();
  const data = useData(() => backend.listDuels(), [backend], { poll: 15_000 });

  const header = (
    <PageHeader title="Duels" subtitle="Misez un de vos personnages contre celui d’un autre. La roue choisit le jeu, vous jouez pour de vrai, le gagnant prend le personnage du perdant.">
      <div className="button-row">
        <Link className="btn btn-primary" to="/duels/nouveau">
          Lancer un défi
        </Link>
      </div>
    </PageHeader>
  );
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
  // Mes duels en cours : tous sujets (ils attendent une action) ; le reste : le sujet choisi.
  const all = data.data;
  const duels = all.filter((d) => universeOf(d.challengerCharacter.id) === universe);
  const mineActive = all.filter((d) => isActive(d) && (d.challengerId === me.id || d.opponentId === me.id));
  const todo = mineActive.filter((d) => duelActions(d, me.id).some((a) => a !== 'annuler'));
  const waiting = mineActive.filter((d) => !todo.includes(d));
  const othersActive = duels.filter((d) => isActive(d) && d.challengerId !== me.id && d.opponentId !== me.id);
  const history = duels.filter((d) => !isActive(d)).slice(0, 30);
  const board = members
    .map((m) => ({ m, ...duelRecord(duels, m.id) }))
    .filter((r) => r.wins + r.losses > 0)
    .sort((x, y) => y.wins - x.wins || x.losses - y.losses);

  const list = (items: Duel[]) => (
    <ul className="duel-list">
      {items.map((d) => (
        <li key={d.id}>
          <DuelCard duel={d} memberById={memberById} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {header}
      <section aria-labelledby="todo-duels">
        <h2 id="todo-duels">À vous de jouer</h2>
        {todo.length ? list(todo) : <p className="muted">Rien à faire pour l’instant.</p>}
      </section>
      {waiting.length ? (
        <section aria-labelledby="wait-duels">
          <h2 id="wait-duels">En attente de l’autre joueur</h2>
          {list(waiting)}
        </section>
      ) : null}
      {othersActive.length ? (
        <section aria-labelledby="other-duels">
          <h2 id="other-duels">Duels en cours dans la famille</h2>
          {list(othersActive)}
        </section>
      ) : null}
      <section aria-labelledby="board-title">
        <h2 id="board-title">Classement</h2>
        {board.length ? (
          <ol className="leaderboard">
            {board.map((r) => (
              <li key={r.m.id}>
                <Avatar member={r.m} size={32} /> <MemberName member={r.m} />
                <span className="score">
                  {r.wins} victoire{r.wins > 1 ? 's' : ''} · {r.losses} défaite{r.losses > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Aucun duel terminé pour l’instant.</p>
        )}
      </section>
      <section aria-labelledby="hist-title">
        <h2 id="hist-title">Historique</h2>
        {history.length ? list(history) : <EmptyState>Pas encore de duel.</EmptyState>}
      </section>
      <details className="card">
        <summary>Les règles</summary>
        <ol className="steps">
          <li>Vous choisissez un adversaire, le personnage que vous misez et celui que vous visez chez lui.</li>
          <li>L’adversaire accepte ou refuse. S’il accepte, la roue tire un jeu au hasard parmi Smash Bros., FIFA, un jeu de combat anime (Dragon Ball FighterZ…), Mario Kart et Wii Sports. Le tirage est fait par la base : impossible de relancer.</li>
          <li>Vous jouez pour de vrai. L’un des deux déclare le gagnant, l’autre confirme (ou conteste : on rejoue).</li>
          <li>Le gagnant récupère le personnage misé par le perdant. Pendant le duel, les deux personnages sont bloqués.</li>
        </ol>
      </details>
    </>
  );
}
