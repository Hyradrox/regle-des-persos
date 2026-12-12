/** Page d'un jeu Pokémon : mon équipe (6 + 1 légendaire + 1 fabuleux), ma liste, Top 10 jeux Pokémon. */
import { Link, useParams } from 'react-router';
import { artworkUrl } from '../../domain/pokemon';
import { generationLabel, loadPokemon, pokemonGameRef } from '../../pokemon';
import { ErrorBox, Loading, PageHeader, useDocumentTitle } from '../../ui/components/basics';
import { LibraryControl, RankingControl } from '../../ui/components/workControls';
import { useData } from '../../ui/useData';
import { TeamBuilder } from './TeamBuilder';

export function PokemonCredit() {
  return (
    <p className="small muted credit">
      Données et images :{' '}
      <a href="https://pokeapi.co" target="_blank" rel="noopener noreferrer">
        PokéAPI<span className="sr-only"> (nouvel onglet)</span>
      </a>
      . Pokémon est une marque de Nintendo, Game Freak et The Pokémon Company ; application familiale sans lien avec eux.
    </p>
  );
}

export default function PokemonGamePage() {
  const { jeu = '' } = useParams();
  const data = useData(loadPokemon, [], { live: false });
  const game = data.data?.games.find((g) => g.id === Number(jeu));
  useDocumentTitle(game?.name ?? 'Pokémon');

  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  if (!data.data) return <Loading label="Chargement des Pokémon…" />;
  if (!game) {
    return (
      <>
        <PageHeader title="Jeu introuvable" />
        <Link to="/explorer">Les jeux Pokémon</Link>
      </>
    );
  }
  const ref = pokemonGameRef(game);
  return (
    <>
      <div className="media-hero pokemon-hero">
        <span className="pokemon-mascots" aria-hidden="true">
          {game.mascots.map((m) => (
            <img key={m} src={artworkUrl(m)} alt="" width={150} height={150} />
          ))}
        </span>
        <div className="stack">
          <PageHeader title={game.name} subtitle={`${generationLabel(game.gen)} · ${game.year}`} />
          <p className="muted">
            Pokédex du jeu : {game.dex.length} Pokémon. Réservez votre équipe de 6, plus un légendaire et un fabuleux : chaque Pokémon n’a qu’un dresseur dans ce jeu.
          </p>
        </div>
      </div>
      <div className="two-cols">
        <LibraryControl media={ref} total={null} />
        <RankingControl media={ref} genres={[]} />
      </div>
      <TeamBuilder game={game} data={data.data} />
      <PokemonCredit />
    </>
  );
}
