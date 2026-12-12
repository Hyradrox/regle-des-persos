/** Page d'un jeu vidéo (IGDB) : infos, ma liste, Top 10 jeux, et ses personnages à réserver. */
import { Link, useParams } from 'react-router';
import { googleTranslateUrl } from '../../anilist/french';
import { useSession } from '../../backend/context';
import { getGame, gameRef } from '../../jeux/client';
import { ErrorBox, Loading, PageHeader, useDocumentTitle } from '../../ui/components/basics';
import { CharacterTop, LibraryControl, RankingControl } from '../../ui/components/workControls';
import { useData } from '../../ui/useData';
import { useGameCharacters } from '../../ui/useGameCharacters';

export default function GamePage() {
  const { id = '' } = useParams();
  const igdbId = Number(id);
  const valid = Number.isInteger(igdbId) && igdbId > 0;
  const { backend } = useSession();
  const game = useData(() => (valid ? getGame((r) => backend.jeux(r), igdbId) : Promise.resolve(null)), [igdbId], { live: false });
  const chars = useGameCharacters(valid && game.data ? igdbId : null);
  useDocumentTitle(game.data?.title ?? 'Jeu vidéo');

  if (game.error) {
    return (
      <>
        <PageHeader title="Jeu vidéo" />
        <ErrorBox error={game.error} onRetry={game.reload} />
      </>
    );
  }
  if (game.loading || (game.data && game.data.igdbId !== igdbId)) return <Loading label="Chargement depuis IGDB…" />;
  if (!game.data) {
    return (
      <>
        <PageHeader title="Jeu introuvable" />
        <p>Ce jeu n’existe pas sur IGDB.</p>
        <Link to="/explorer">Explorer</Link>
      </>
    );
  }
  const g = game.data;
  const ref = gameRef(g);
  const facts = [g.year, g.genres.slice(0, 3).join(', ') || null, g.score ? `${g.score}/100 sur IGDB` : null].filter(Boolean);
  return (
    <>
      <div className="media-hero">
        <img className="media-cover" src={g.image} alt="" width={230} height={325} />
        <div className="stack">
          <PageHeader title={g.title} subtitle={g.developers.length ? `Par ${g.developers.join(', ')}` : undefined} />
          {facts.length ? <p className="muted">{facts.join(' · ')}</p> : null}
          {g.platforms.length ? (
            <ul className="chips" aria-label="Plateformes">
              {g.platforms.map((p) => (
                <li key={p} className="chip">
                  {p}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="two-cols">
        <LibraryControl media={ref} total={null} />
        <RankingControl media={ref} genres={[]} />
      </div>
      {g.summary ? (
        <details className="card synopsis">
          <summary>Résumé (en anglais)</summary>
          <p className="pre-line" lang="en">
            {g.summary}
          </p>
          <a className="btn btn-secondary btn-sm" href={googleTranslateUrl(g.summary)} target="_blank" rel="noopener noreferrer">
            Traduire en français avec Google Traduction<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </details>
      ) : null}
      <CharacterTop anime={ref} chars={chars} source="IGDB" />
      <p className="small muted credit">
        Données et images :{' '}
        <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
          IGDB.com<span className="sr-only"> (nouvel onglet)</span>
        </a>
        .
      </p>
    </>
  );
}
