/**
 * Accueil : le choix du sujet (anime et manga, jeux vidéo, Pokémon), ce qui attend une action, ses
 * chiffres et l'activité de la famille dans ce sujet.
 */
import { Link, useNavigate } from 'react-router';
import { useState } from 'react';
import { useSession } from '../backend/context';
import { gameById } from '../domain/games';
import { duelActions } from '../domain/rules';
import type { Claim, Duel } from '../types';
import { Avatar, ErrorBox, MemberName, PageHeader, plural, SkeletonGrid, useDocumentTitle } from '../ui/components/basics';
import { universeInfo, universeOf, universeTypes, workPath } from '../domain/universe';
import { useData } from '../ui/useData';
import { UniverseSwitch, useUniverse } from '../ui/universe';

/** Textes de l'accueil propres à chaque sujet. */
const TEXTS = {
  anime: {
    sub: 'Choisissez vos persos avant les autres, classez vos œuvres et défiez la famille.',
    search: 'Chercher un anime (ex. One Piece, Naruto…)',
    defile: 'Les anime passent : choisissez vos persos',
    tournoi: 'Votre Top 10 de tous les temps',
    done: ['vu ou lu', 'vus ou lus'],
  },
  jeux: {
    sub: 'Réservez les personnages de vos jeux avant les autres, classez vos jeux et défiez la famille.',
    search: 'Chercher un jeu (ex. Zelda, Mario…)',
    defile: 'Les jeux passent : choisissez vos persos',
    tournoi: 'Vos personnages de jeux s’affrontent',
    done: ['jeu fini', 'jeux finis'],
  },
  pokemon: {
    sub: 'Dans chaque jeu Pokémon, composez votre équipe de 6 (légendaires compris), avant les autres.',
    search: 'Chercher un jeu Pokémon (ex. Rouge, Écarlate…)',
    defile: 'Jeu après jeu : composez vos équipes',
    tournoi: 'Votre Top 10 Pokémon de tous les temps',
    done: ['jeu fini', 'jeux finis'],
  },
} as const;

type Activity = { at: string; kind: 'claim'; claim: Claim } | { at: string; kind: 'duel'; duel: Duel };

export default function Home() {
  const { backend, me, self, memberById } = useSession();
  const { universe } = useUniverse();
  const info = universeInfo(universe);
  const text = TEXTS[universe];
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  useDocumentTitle(`Bonjour ${self?.displayName ?? ''}`.trim());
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
      <SkeletonGrid count={4} />
    </>
  );
  // Tout est montré pour le sujet choisi, sauf les duels qui attendent une action (tous sujets).
  const { duels, recent } = data.data;
  const mine = data.data.mine.filter((c) => universeOf(c.animeId) === universe);
  const types = universeTypes(universe);
  const library = data.data.library.filter((e) => types.includes(e.type));
  const subjectDuels = duels.filter((d) => universeOf(d.challengerCharacter.id) === universe);
  const todo = duels.filter((d) => duelActions(d, me.id).length > 0 && !(d.status === 'propose' && d.challengerId === me.id));
  const waiting = duels.filter((d) => d.challengerId === me.id && d.status === 'propose');
  const activity: Activity[] = [
    ...recent.filter((c) => universeOf(c.animeId) === universe).map((c) => ({ at: c.acquiredAt, kind: 'claim' as const, claim: c })),
    ...subjectDuels.filter((d) => d.status === 'termine').slice(0, 8).map((d) => ({ at: d.updatedAt, kind: 'duel' as const, duel: d })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 12);

  const seen = library.filter((e) => e.status === 'termine').length;
  const wins = subjectDuels.filter((d) => d.status === 'termine' && d.winnerId === me.id).length;

  return (
    <>
      <UniverseSwitch label="Sujet de l’application" />
      <section className={`hero${self?.banner ? ' hero-has-banner' : ''}`} aria-labelledby="hero-title">
        {self?.banner ? (
          <div className="hero-banner" aria-hidden="true">
            <img src={self.banner.url} alt="" style={{ objectPosition: `50% ${self.banner.y}%` }} />
          </div>
        ) : null}
        <div className="hero-top">
          <Avatar member={self} size={56} />
          <div>
            <p className="eyebrow">
              Règle des persos · <span aria-hidden="true">{info.emoji}</span> {info.label}
            </p>
            <h1 id="hero-title" tabIndex={-1}>
              Bonjour {self?.displayName ?? ''}
            </h1>
          </div>
        </div>
        <p className="hero-sub">{text.sub}</p>
        <ul className="hero-stats" aria-label="Mes chiffres">
          <li>
            <Link to="/tops">
              <strong>{mine.length}</strong> {universe === 'pokemon' ? 'Pokémon' : `perso${mine.length > 1 ? 's' : ''}`}
            </Link>
          </li>
          <li>
            <Link to="/liste">
              <strong>{seen}</strong> {seen > 1 ? text.done[1] : text.done[0]}
            </Link>
          </li>
          <li>
            <Link to="/duels">
              <strong>{wins}</strong> victoire{wins > 1 ? 's' : ''}
            </Link>
          </li>
        </ul>
      </section>
      <form
        className="search-hero"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/explorer?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <label htmlFor="home-search" className="sr-only">
          {text.search}
        </label>
        <input id="home-search" type="search" placeholder={text.search} value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} />
        <button type="submit" className="btn btn-primary">
          Chercher
        </button>
      </form>

      <div className="play-buttons">
        <Link className="play-btn" to="/defile">
          {self?.menuImages.defile ? (
            <img className="section-pic play-pic" src={self.menuImages.defile} alt="" width={45} height={45} />
          ) : (
            <span className="play-emoji" aria-hidden="true">
              🎞️
            </span>
          )}
          <span>
            <strong>Défilé</strong>
            <span className="small">{text.defile}</span>
          </span>
        </Link>
        <Link className="play-btn" to="/tournoi">
          {self?.menuImages.tournoi ? (
            <img className="section-pic play-pic" src={self.menuImages.tournoi} alt="" width={45} height={45} />
          ) : (
            <span className="play-emoji" aria-hidden="true">
              🏆
            </span>
          )}
          <span>
            <strong>Tournoi</strong>
            <span className="small">{text.tournoi}</span>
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

      {waiting.length ? <p className="small muted">{plural(waiting.length, 'défi envoyé attend', 'défis envoyés attendent')} une réponse.</p> : null}

      {!mine.length ? (
        <section className="card" aria-labelledby="start-title">
          <h2 id="start-title" className="card-title">
            Pour commencer
          </h2>
          <ol className="steps">
            {universe === 'pokemon' ? (
              <li>
                Choisissez un <Link to="/explorer">jeu Pokémon</Link> (ou lancez le <Link to="/defile">défilé</Link>) et composez votre équipe de 6 Pokémon, légendaires et fabuleux compris. Dans ce jeu, personne d’autre ne peut les prendre.
              </li>
            ) : (
              <li>
                Lancez le <Link to="/defile">défilé</Link> (ou <Link to="/explorer">cherchez {universe === 'jeux' ? 'un jeu' : 'un anime'}</Link>) et touchez vos personnages préférés dans l’ordre, de 1 à 5 : ils deviennent à vous, personne d’autre ne peut les prendre.
              </li>
            )}
            <li>
              Ensuite, le <Link to="/tournoi">tournoi</Link> les fait s’affronter pour former votre Top 10 de tous les temps.
            </li>
            <li>
              Remplissez vos <Link to="/tops?onglet=top10">tops 10</Link> et <Link to="/liste">votre liste</Link> de ce que vous avez {universe === 'anime' ? 'vu ou lu' : 'joué'}.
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
                    <Link to={workPath(a.claim.animeId)}>{a.claim.animeTitle}</Link>)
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
          <p className="muted">Rien pour l’instant dans ce sujet. Soyez le premier à choisir {universe === 'pokemon' ? 'un Pokémon' : 'un personnage'} !</p>
        )}
      </section>
    </>
  );
}
