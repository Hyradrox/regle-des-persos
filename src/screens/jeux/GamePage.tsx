/**
 * Page d'un jeu vidéo : infos, ma liste, Top 10 jeux, et ses personnages à réserver. Adresse :
 * /jeu/Q123 (Wikidata) ou /jeu/1942 (IGDB).
 */
import { Link, useParams } from 'react-router';
import { frenchSummary, googleTranslateUrl } from '../../anilist/french';
import { useSession } from '../../backend/context';
import { parseGameKey } from '../../domain/universe';
import { gameRef } from '../../jeux/client';
import { GameCredit } from '../../jeux/Credit';
import { gameDetail, SOURCE_NAME, sourceOfKey } from '../../jeux/source';
import { ErrorBox, Loading, PageHeader, useDocumentTitle } from '../../ui/components/basics';
import { CharacterTop, LibraryControl, RankingControl } from '../../ui/components/workControls';
import { useData } from '../../ui/useData';
import { useGameCharacters } from '../../ui/useGameCharacters';

export default function GamePage() {
  const { id: key = '' } = useParams();
  const valid = parseGameKey(key) !== null;
  const source = sourceOfKey(key);
  const { backend } = useSession();
  const game = useData(() => (valid ? gameDetail(backend, key) : Promise.resolve(null)), [key], { live: false });
  const article = game.data?.key === key ? game.data.articleFr : null;
  const fr = useData(() => (article ? frenchSummary(article) : Promise.resolve(null)), [article], { live: false });
  const chars = useGameCharacters(valid && game.data ? key : null);
  useDocumentTitle(game.data?.title ?? 'Jeu vidéo');

  if (game.error) {
    return (
      <>
        <PageHeader title="Jeu vidéo" />
        <ErrorBox error={game.error} onRetry={game.reload} />
      </>
    );
  }
  if (game.loading || (game.data && game.data.key !== key)) return <Loading label={`Chargement depuis ${SOURCE_NAME[source]}…`} />;
  if (!game.data) {
    return (
      <>
        <PageHeader title="Jeu introuvable" />
        <p>Ce jeu n’existe pas sur {SOURCE_NAME[source]}.</p>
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
          {g.description ? <p>{g.description.charAt(0).toUpperCase() + g.description.slice(1)}</p> : null}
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
      {fr.data ? (
        <section className="card" aria-labelledby="presentation-title">
          <h2 id="presentation-title" className="card-title">
            Présentation
          </h2>
          <p>{fr.data.text}</p>
          <p className="small muted">
            Source :{' '}
            <a href={fr.data.url} target="_blank" rel="noopener noreferrer">
              Wikipédia<span className="sr-only"> (nouvel onglet)</span>
            </a>{' '}
            (texte sous licence CC BY-SA 4.0).
          </p>
        </section>
      ) : null}
      {g.summaryEn ? (
        <details className="card synopsis">
          <summary>Résumé (en anglais)</summary>
          <p className="pre-line" lang="en">
            {g.summaryEn}
          </p>
          <a className="btn btn-secondary btn-sm" href={googleTranslateUrl(g.summaryEn)} target="_blank" rel="noopener noreferrer">
            Traduire en français avec Google Traduction<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </details>
      ) : null}
      <CharacterTop anime={ref} chars={chars} source={SOURCE_NAME[source]} />
      <GameCredit source={source} />
    </>
  );
}
