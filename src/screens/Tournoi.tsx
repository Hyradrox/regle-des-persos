/**
 * Tournoi : vos personnages s'affrontent deux par deux, vous choisissez à chaque fois votre préféré.
 * Le tableau désigne votre n°1, puis les places suivantes, jusqu'à votre Top 10 de tous les temps,
 * enregistré dans votre profil (visible par la famille). La partie en cours est gardée sur
 * l'appareil : on peut s'arrêter et reprendre. Un tournoi (et un Top 10) par sujet : anime et manga,
 * jeux vidéo, Pokémon.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { answer, estimatedMatches, nextStep, sameParticipants, startTournament, TOP_SIZE, undo, type TournamentState } from '../domain/tournament';
import type { Claim, TopCharacter } from '../types';
import { EmptyState, ErrorBox, Loading, PageHeader } from '../ui/components/basics';
import { useConfirm, useToast } from '../ui/components/feedback';
import { universeInfo, universeOf, type Universe } from '../domain/universe';
import { useData } from '../ui/useData';
import { useUniverse } from '../ui/universe';

/** Partie en cours, par membre et par sujet (anime : l'ancienne clé, pour reprendre une partie). */
const key = (userId: string, universe: Universe) => `regle-des-persos:tournoi:${userId}${universe === 'anime' ? '' : `:${universe}`}`;

function load(userId: string, universe: Universe): TournamentState | null {
  try {
    const raw = localStorage.getItem(key(userId, universe));
    const s = raw ? (JSON.parse(raw) as TournamentState) : null;
    return s && Array.isArray(s.ids) && s.answers && Array.isArray(s.history) ? s : null;
  } catch {
    return null;
  }
}

function persist(userId: string, universe: Universe, s: TournamentState | null): void {
  try {
    if (s) localStorage.setItem(key(userId, universe), JSON.stringify(s));
    else localStorage.removeItem(key(userId, universe));
  } catch {
    /* stockage indisponible : le tournoi ne pourra pas être repris plus tard */
  }
}

/** Top 10 personnages (aussi affiché sur Mes tops et la page d'un membre). */
export function TopCharactersView({ entries }: { entries: TopCharacter[] }) {
  return (
    <ol className="top-chars">
      {entries.map((e) => (
        <li key={e.characterId} className={e.rank <= 3 ? `podium podium-${e.rank}` : undefined}>
          <span className="rank-badge">{e.rank}</span>
          <img src={e.characterImage} alt="" width={64} height={90} loading="lazy" />
          <span className="top-chars-name">
            {e.characterName}
            <span className="small muted">{e.animeTitle}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Fighter({ claim, onPick, disabled }: { claim: Claim; onPick: () => void; disabled: boolean }) {
  return (
    <button type="button" className="fighter" onClick={onPick} disabled={disabled}>
      <img src={claim.characterImage} alt="" width={220} height={308} />
      <span className="fighter-name">{claim.characterName}</span>
      <span className="fighter-anime">{claim.animeTitle}</span>
      <span className="fighter-cta">
        Je préfère<span className="sr-only"> {claim.characterName}</span>
      </span>
    </button>
  );
}

export default function Tournoi() {
  const { universe } = useUniverse();
  return <SubjectTournament key={universe} universe={universe} />;
}

function SubjectTournament({ universe }: { universe: Universe }) {
  const { backend, me } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const what = universeInfo(universe).characters;
  const [state, setState] = useState<TournamentState | null>(() => load(me.id, universe));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const data = useData(
    async () => {
      const [all, top] = await Promise.all([backend.claimsOf(me.id), backend.topCharactersOf(me.id).catch(() => [] as TopCharacter[])]);
      // Seulement les personnages (ou Pokémon) du sujet choisi.
      const claims = all.filter((c) => universeOf(c.characterId) === universe);
      const saved = top.filter((e) => universeOf(e.characterId) === universe).sort((a, b) => a.rank - b.rank);
      return { claims, saved };
    },
    [backend, me.id, universe],
  );

  const update = (s: TournamentState | null) => {
    setState(s);
    persist(me.id, universe, s);
  };

  const save = async (ranking: number[]) => {
    setSaving(true);
    setSaveError(null);
    try {
      await backend.setTopCharacters(ranking, universe);
      toast('Votre Top 10 de tous les temps est enregistré !');
    } catch (e) {
      setSaveError(e);
    } finally {
      setSaving(false);
    }
  };

  const header = <PageHeader title="Tournoi" subtitle={state ? undefined : `Vos ${what} s’affrontent deux par deux : choisissez à chaque fois votre préféré. À la fin, votre Top 10 de tous les temps.`} />;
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
  const { claims, saved } = data.data;
  const byId = new Map(claims.map((c) => [c.characterId, c]));
  const ids = claims.map((c) => c.characterId);

  // Pas de tournoi en cours : présentation.
  if (!state) {
    return (
      <>
        {header}
        {saved.length ? (
          <section className="card" aria-labelledby="saved-title">
            <h2 id="saved-title" className="card-title">
              Mon Top 10 de tous les temps
            </h2>
            <TopCharactersView entries={saved} />
          </section>
        ) : null}
        {ids.length >= 2 ? (
          <div className="card stack">
            <p>
              Vous avez <strong>{ids.length} {what}</strong>. Le tournoi demande environ <strong>{estimatedMatches(ids.length)} duels</strong> au plus ; vous pouvez vous arrêter et reprendre plus tard.
            </p>
            {ids.length < TOP_SIZE ? <p className="small muted">Avec moins de 10 {what}, votre top en contiendra {ids.length}. Le défilé permet d’en choisir d’autres.</p> : null}
            <div className="button-row">
              <button type="button" className="btn btn-primary" onClick={() => update(startTournament(ids))}>
                {saved.length ? 'Refaire le tournoi' : 'Commencer le tournoi'}
              </button>
              <Link className="btn btn-secondary" to="/defile">
                Choisir d’autres {what}
              </Link>
            </div>
          </div>
        ) : (
          <EmptyState action={<Link className="btn btn-primary" to="/defile">Lancer le défilé</Link>}>Il faut au moins 2 {what} pour un tournoi. Choisissez-en dans le défilé !</EmptyState>
        )}
      </>
    );
  }

  // Personnages changés depuis le début (nouveaux choix, duel gagné ou perdu).
  if (!sameParticipants(state, ids)) {
    return (
      <>
        {header}
        <div className="notice stack">
          <p>Vos {what} ont changé depuis le début de ce tournoi (nouveaux choix ou duels). Recommencez pour qu’ils y soient tous.</p>
          <div className="button-row">
            <button type="button" className="btn btn-primary" disabled={ids.length < 2} onClick={() => update(startTournament(ids))}>
              Recommencer avec mes {ids.length} {what}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => update(null)}>
              Abandonner
            </button>
          </div>
        </div>
      </>
    );
  }

  const step = nextStep(state);
  const restart = async () => {
    if (await confirm({ title: 'Recommencer le tournoi ?', message: 'Les duels déjà joués seront oubliés.', confirmLabel: 'Recommencer', danger: true })) update(startTournament(ids));
  };

  if (step.kind === 'done') {
    const ranking: TopCharacter[] = step.ranking.map((id, i) => {
      const c = byId.get(id) as Claim;
      return { rank: i + 1, characterId: id, characterName: c.characterName, characterImage: c.characterImage, animeTitle: c.animeTitle };
    });
    const isSaved = saved.length === ranking.length && saved.every((s, i) => s.characterId === ranking[i].characterId);
    return (
      <>
        {header}
        <section className="card" aria-labelledby="result-title">
          <h2 id="result-title" className="card-title">
            🏆 Mon Top {ranking.length} de tous les temps
          </h2>
          <TopCharactersView entries={ranking} />
        </section>
        {saveError ? <ErrorBox error={saveError} /> : null}
        <div className="button-row">
          {isSaved ? (
            <p className="notice notice-ok">Enregistré dans votre profil : la famille peut le voir.</p>
          ) : (
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save(step.ranking)}>
              {saving ? 'Enregistrement…' : 'Enregistrer mon Top 10'}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => void restart()}>
            Refaire le tournoi
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => update(undo(state))}>
            Revenir au dernier duel
          </button>
        </div>
      </>
    );
  }

  const a = byId.get(step.a) as Claim;
  const b = byId.get(step.b) as Claim;
  const pct = Math.min(99, Math.round((step.done / step.total) * 100));
  const pick = (winner: number) => {
    const next = answer(state, step.a, step.b, winner);
    update(next);
    const after = nextStep(next);
    // Dernier duel : enregistrement direct du Top 10.
    if (after.kind === 'done') void save(after.ranking);
  };

  return (
    <>
      {header}
      <div className="tournament-bar">
        <span className="round-label">{step.round}</span>
        <span className="small muted">
          Duel {step.done + 1} · environ {step.total} au plus
        </span>
      </div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avancement du tournoi">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="center fighter-question" aria-live="polite">
        Lequel préférez-vous : {a.characterName} ou {b.characterName} ?
      </p>
      <div className="fighters">
        <Fighter claim={a} onPick={() => pick(step.a)} disabled={saving} />
        <span className="vs" aria-hidden="true">
          VS
        </span>
        <Fighter claim={b} onPick={() => pick(step.b)} disabled={saving} />
      </div>
      {saveError ? <ErrorBox error={saveError} /> : null}
      <div className="button-row center-row">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!state.history.length} onClick={() => update(undo(state))}>
          Annuler le dernier choix
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void restart()}>
          Recommencer
        </button>
      </div>
      <p className="small muted center">Vous pouvez quitter : le tournoi reprendra ici.</p>
    </>
  );
}
