/** Crédit des données des jeux vidéo, selon la source. */
import { SOURCE_CREDIT, type GameSourceId } from './source';

export function GameCredit({ source }: { source: GameSourceId }) {
  const c = SOURCE_CREDIT[source];
  return (
    <p className="small muted credit">
      Données :{' '}
      <a href={c.url} target="_blank" rel="noopener noreferrer">
        {c.label}
        <span className="sr-only"> (nouvel onglet)</span>
      </a>
      {source === 'wikidata'
        ? '. Images : Wikipédia et wikis de fans (Fandom), droits réservés à leurs auteurs.'
        : '. Portraits manquants complétés par les wikis de fans (Fandom) et Wikipédia, droits réservés à leurs auteurs.'}
    </p>
  );
}
