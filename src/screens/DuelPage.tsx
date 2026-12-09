/** Un duel : face-à-face, roue des jeux, actions de chaque joueur. */
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useSession } from '../backend/context';
import { gameById } from '../domain/games';
import { duelActions, duelStatusLabel, errorMessage, isActive } from '../domain/rules';
import { Avatar, ErrorBox, Loading, MemberName, PageHeader } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { Wheel } from '../ui/components/Wheel';
import { useData } from '../ui/useData';

const SEEN_PREFIX = 'regle-des-persos:roue-vue:';

function wheelSeen(id: string): boolean {
  try {
    return localStorage.getItem(SEEN_PREFIX + id) === '1';
  } catch {
    return true;
  }
}

function markSeen(id: string): void {
  try {
    localStorage.setItem(SEEN_PREFIX + id, '1');
  } catch {
    /* rien */
  }
}

export default function DuelPage() {
  const { id = '' } = useParams();
  const { backend, me, memberById } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [replay, setReplay] = useState(0);
  const data = useData(async () => (await backend.listDuels()).find((d) => d.id === id) ?? null, [backend, id], { poll: 10_000 });

  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  if (data.data === undefined) return <Loading />;
  const d = data.data;
  if (!d) {
    return (
      <>
        <PageHeader title="Duel introuvable" />
        <Link to="/duels">Retour aux duels</Link>
      </>
    );
  }
  const a = memberById.get(d.challengerId);
  const b = memberById.get(d.opponentId);
  const actions = duelActions(d, me.id);
  const other = d.challengerId === me.id ? b : a;
  const game = gameById(d.game);
  const spin = d.game !== null && (replay > 0 || !wheelSeen(d.id));

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(errorMessage(e));
      data.reload();
    } finally {
      setBusy(false);
    }
  };

  const winnerName = memberById.get(d.reportedWinner ?? '')?.displayName ?? '?';

  return (
    <>
      <PageHeader title={`Duel : ${a?.displayName ?? '?'} contre ${b?.displayName ?? '?'}`} subtitle={duelStatusLabel(d.status)} />
      <div className="faceoff">
        {[
          { m: a, c: d.challengerCharacter, id: d.challengerId },
          { m: b, c: d.opponentCharacter, id: d.opponentId },
        ].map((side, i) => (
          <div key={side.id} className={`faceoff-side${d.winnerId === side.id ? ' winner' : ''}${d.status === 'termine' && d.winnerId !== side.id ? ' loser' : ''}`}>
            <div className="faceoff-player">
              <Avatar member={side.m} size={36} /> <MemberName member={side.m} />
            </div>
            <img src={side.c.image} alt="" width={150} height={210} />
            <p className="faceoff-char">{side.c.name}</p>
            {i === 0 ? (
              <span className="vs" aria-hidden="true">
                VS
              </span>
            ) : null}
          </div>
        ))}
      </div>

      <section className="card" aria-labelledby="wheel-title">
        <h2 id="wheel-title" className="card-title">
          La roue des jeux
        </h2>
        <Wheel key={`${d.game}-${replay}`} game={d.game} spin={spin} onDone={() => markSeen(d.id)} />
        {d.game ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReplay((r) => r + 1)}>
            Revoir le tirage
          </button>
        ) : null}
      </section>

      <section className="card stack" aria-labelledby="next-title">
        <h2 id="next-title" className="card-title">
          {d.status === 'termine' ? 'Résultat' : 'Et maintenant ?'}
        </h2>
        {d.status === 'propose' ? (
          <p>{d.opponentId === me.id ? `${a?.displayName ?? '?'} vous défie : acceptez pour lancer la roue.` : `En attente de la réponse de ${b?.displayName ?? '?'}.`}</p>
        ) : d.status === 'en_cours' ? (
          <p>
            Jouez une partie de <strong>{game?.label}</strong> ({game?.hint}). Ensuite, l’un de vous déclare le gagnant.
          </p>
        ) : d.status === 'a_confirmer' ? (
          <p>
            {d.reportedBy === me.id ? `Vous avez déclaré que ${winnerName} a gagné. ${other?.displayName ?? 'L’autre joueur'} doit confirmer.` : `${memberById.get(d.reportedBy ?? '')?.displayName ?? '?'} dit que ${winnerName} a gagné. C’est bien ça ?`}
          </p>
        ) : d.status === 'termine' ? (
          <p className="result">
            🏆 <MemberName member={memberById.get(d.winnerId ?? '')} /> a gagné{game ? ` à ${game.label}` : ''} et récupère{' '}
            <strong>{d.winnerId === d.challengerId ? d.opponentCharacter.name : d.challengerCharacter.name}</strong>.
          </p>
        ) : (
          <p>{d.status === 'refuse' ? `${b?.displayName ?? '?'} a refusé le défi.` : 'Défi annulé.'} Les personnages restent à leurs propriétaires.</p>
        )}
        <div className="button-row">
          {actions.includes('accepter') ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(() => backend.respondDuel(d.id, true), 'Défi accepté : la roue tourne !')}>
              Accepter et lancer la roue
            </button>
          ) : null}
          {actions.includes('refuser') ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={async () => {
                if (await confirm({ title: 'Refuser le défi ?', message: 'Aucun personnage ne change de main.', confirmLabel: 'Refuser' })) void run(() => backend.respondDuel(d.id, false), 'Défi refusé.');
              }}
            >
              Refuser
            </button>
          ) : null}
          {actions.includes('annuler') ? (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => backend.cancelDuel(d.id), 'Défi annulé.')}>
              Annuler mon défi
            </button>
          ) : null}
          {actions.includes('declarer') ? (
            <>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(() => backend.reportDuel(d.id, me.id), `C’est noté : ${other?.displayName ?? 'l’autre joueur'} doit confirmer.`)}>
                J’ai gagné
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => backend.reportDuel(d.id, other?.id ?? ''), `C’est noté : ${other?.displayName ?? 'l’autre joueur'} doit confirmer.`)}>
                {other?.displayName ?? 'L’autre'} a gagné
              </button>
            </>
          ) : null}
          {actions.includes('confirmer') ? (
            <>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(() => backend.confirmDuel(d.id, true), 'Résultat confirmé.')}>
                Oui, {winnerName} a gagné
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => backend.confirmDuel(d.id, false), 'Contesté : rejouez la partie.')}>
                Non, on rejoue
              </button>
            </>
          ) : null}
        </div>
        {isActive(d) && !actions.length ? <p className="small muted">Cette page se met à jour toute seule.</p> : null}
      </section>
      <p>
        <Link to="/duels">← Tous les duels</Link>
      </p>
    </>
  );
}
