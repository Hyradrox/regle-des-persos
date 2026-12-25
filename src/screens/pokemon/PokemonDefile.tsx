/**
 * Défilé, sujet Pokémon : les jeux passent un par un, du plus ancien au plus récent. Pour chacun,
 * on compose son équipe de 6 (légendaires et fabuleux compris), puis « Jeu suivant ». Les jeux où
 * l'on a déjà une équipe ou des Pokémon (gagnés en duel), ou qu'on a passés, ne reviennent pas.
 */
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../backend/context';
import { artworkUrl } from '../../domain/pokemon';
import { pokemonGameWork } from '../../domain/universe';
import { generationLabel, loadPokemon } from '../../pokemon';
import { EmptyState, ErrorBox, PageHeader, SkeletonGrid } from '../../ui/components/basics';
import { useData } from '../../ui/useData';
import { readJson, writeJson } from '../defile/common';
import { PokemonCredit } from './PokemonGamePage';
import { TeamBuilder } from './TeamBuilder';

export function PokemonDefile() {
  const { backend, me } = useSession();
  const data = useData(loadPokemon, [], { live: false });
  // Lu une fois : composer son équipe crée le top du jeu, sans faire passer au jeu suivant. Un jeu
  // où l'on a une équipe ou des Pokémon (même gagnés en duel) est fait.
  const tops = useData(async () => {
    const [list, claims] = await Promise.all([backend.topsOf(me.id), backend.claimsOf(me.id)]);
    return new Set([...list.map((t) => t.animeId), ...claims.map((c) => c.animeId)]);
  }, [backend, me.id], { live: false });
  const [skipped, setSkipped] = useState<number[]>(() => readJson<number[]>(`passes:pokemon:${me.id}`, []));
  const [done, setDone] = useState<number[]>([]);
  const announce = useRef<HTMLParagraphElement>(null);

  const header = (
    <PageHeader title="Défilé" subtitle="Jeu après jeu, composez votre équipe de 6 Pokémon, légendaires compris.">
      {skipped.length ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setSkipped([]);
            writeJson(`passes:pokemon:${me.id}`, []);
          }}
        >
          Revoir les {skipped.length} jeux passés
        </button>
      ) : null}
    </PageHeader>
  );
  if (data.error || tops.error) {
    return (
      <>
        {header}
        <ErrorBox error={data.error ?? tops.error} onRetry={data.error ? data.reload : tops.reload} />
      </>
    );
  }
  if (!data.data || !tops.data) {
    return (
      <>
        {header}
        <SkeletonGrid count={8} label="Chargement des Pokémon…" />
      </>
    );
  }
  const games = [...data.data.games].sort((a, b) => a.year - b.year || a.id - b.id);
  // Un jeu où l'on avait déjà une équipe en arrivant est fait.
  const handled = (id: number) => skipped.includes(id) || done.includes(id) || tops.data?.has(pokemonGameWork(id));
  const todo = games.filter((g) => !handled(g.id));
  const current = todo[0];
  const next = (mark: (id: number) => void) => {
    if (!current) return;
    mark(current.id);
    window.setTimeout(() => announce.current?.focus(), 50);
  };

  return (
    <>
      {header}
      <p className="sr-only" tabIndex={-1} ref={announce} aria-live="polite">
        {current ? `Jeu suivant : ${current.name}` : ''}
      </p>
      {current ? (
        <>
          <p className="defile-count">
            {done.length ? <span className="tag tag-ok">{done.length} fait{done.length > 1 ? 's' : ''}</span> : null}
            <span className="muted">encore {todo.length} à venir</span>
          </p>
          <section className="stage" aria-labelledby="stage-title">
            <div className="stage-hero pokemon-stage-hero">
              <span className="pokemon-mascots" aria-hidden="true">
                {current.mascots.map((m) => (
                  <img key={m} src={artworkUrl(m)} alt="" width={110} height={110} />
                ))}
              </span>
              <div className="stage-info">
                <p className="eyebrow">
                  {generationLabel(current.gen)} · {current.year}
                </p>
                <h2 id="stage-title" className="stage-title">
                  <Link to={`/pokemon/${current.id}`}>{current.name}</Link>
                </h2>
              </div>
            </div>
            <TeamBuilder key={current.id} game={current} data={data.data} level={3} />
            <div className="button-row stage-actions">
              <button type="button" className="btn btn-primary" onClick={() => next((id) => setDone((d) => [...d, id]))}>
                Jeu suivant
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  next((id) => {
                    const list = [...skipped, id].slice(-100);
                    setSkipped(list);
                    writeJson(`passes:pokemon:${me.id}`, list);
                  })
                }
              >
                Passer ce jeu
              </button>
            </div>
          </section>
        </>
      ) : (
        <EmptyState icon="🏁" action={<Link className="btn btn-primary" to="/tournoi">Lancer le tournoi</Link>}>
          Vous avez fait le tour des jeux Pokémon. Lancez le tournoi pour votre Top 10 Pokémon de tous les temps.
        </EmptyState>
      )}
      <PokemonCredit />
    </>
  );
}
