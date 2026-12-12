/** Les jeux Pokémon (Explorer, sujet Pokémon) : choisir un jeu pour y composer son équipe. */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSession } from '../../backend/context';
import { artworkUrl } from '../../domain/pokemon';
import { pokemonGameWork } from '../../domain/universe';
import { generationLabel, loadPokemon, type PokemonGame } from '../../pokemon';
import { ErrorBox, SkeletonGrid } from '../../ui/components/basics';
import { useData } from '../../ui/useData';
import { PokemonCredit } from './PokemonGamePage';

export function PokemonGameCard({ game, count }: { game: PokemonGame; count?: number }) {
  return (
    <article className="media-card">
      <Link to={`/pokemon/${game.id}`} className="media-link">
        <span className="media-poster pokemon-poster">
          <img src={artworkUrl(game.mascots[0] ?? 25)} alt="" loading="lazy" width={230} height={230} />
          {count ? (
            <span className="score-chip">
              {count} <span className="sr-only">Pokémon réservés</span>
              <span aria-hidden="true">★</span>
            </span>
          ) : null}
        </span>
        <span className="media-title">{game.name}</span>
      </Link>
      <span className="media-meta">
        {generationLabel(game.gen)} · {game.year}
      </span>
    </article>
  );
}

export function PokemonGames() {
  const { backend, me } = useSession();
  const [params] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const data = useData(loadPokemon, [], { live: false });
  const mine = useData(async () => {
    const counts = new Map<number, number>();
    for (const c of await backend.claimsOf(me.id)) counts.set(c.animeId, (counts.get(c.animeId) ?? 0) + 1);
    return counts;
  }, [backend, me.id]);
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  if (!data.data) return <SkeletonGrid count={8} label="Chargement des jeux Pokémon…" />;
  const needle = q.trim().toLowerCase();
  const games = data.data.games.filter((g) => !needle || g.name.toLowerCase().includes(needle) || String(g.year).includes(needle));
  const gens = [...new Set(games.map((g) => g.gen))];
  return (
    <>
      <div className="filters" role="search">
        <div className="field field-grow">
          <label htmlFor="poke-games-q">Jeu</label>
          <input id="poke-games-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} placeholder="Rouge, Or, Écarlate…" />
        </div>
      </div>
      {gens.map((gen) => (
        <section key={gen} aria-labelledby={`gen-${gen}`}>
          <h2 id={`gen-${gen}`}>{generationLabel(gen)}</h2>
          <div className="media-grid">
            {games
              .filter((g) => g.gen === gen)
              .map((g) => (
                <PokemonGameCard key={g.id} game={g} count={mine.data?.get(pokemonGameWork(g.id))} />
              ))}
          </div>
        </section>
      ))}
      {!games.length ? <p className="muted">Aucun jeu ne correspond.</p> : null}
      <PokemonCredit />
    </>
  );
}
