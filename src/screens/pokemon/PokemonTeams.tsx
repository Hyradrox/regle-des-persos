/** Équipes Pokémon d'un membre, jeu par jeu (profil, page d'un membre). */
import { Link } from 'react-router';
import { isRetiredPokemonWork, kindLabel, pokemonKind, slotBadge, slotLabel, spriteUrl, TEAM_SIZE } from '../../domain/pokemon';
import { decodePokemonClaim, workPath } from '../../domain/universe';
import type { AnimeTop, Claim } from '../../types';
import { EmptyState } from '../../ui/components/basics';

export function PokemonTeams({ claims, tops, editable }: { claims: Claim[]; tops: AnimeTop[]; editable: boolean }) {
  const games = new Map<number, { title: string; image: string; claims: Claim[] }>();
  for (const t of tops) games.set(t.animeId, { title: t.animeTitle, image: t.animeImage, claims: [] });
  for (const c of claims) {
    const g = games.get(c.animeId) ?? { title: c.animeTitle, image: c.animeImage, claims: [] };
    g.claims.push(c);
    games.set(c.animeId, g);
  }
  const list = [...games.entries()].filter(([, g]) => g.claims.length || editable).sort((a, b) => a[0] - b[0]);
  if (!list.length) {
    return (
      <EmptyState icon="⚡" action={editable ? <Link className="btn btn-primary" to="/explorer">Choisir un jeu Pokémon</Link> : undefined}>
        {editable ? 'Aucune équipe pour l’instant. Choisissez un jeu, puis vos 6 Pokémon (légendaires compris).' : 'Aucune équipe pour l’instant.'}
      </EmptyState>
    );
  }
  return (
    <div className="anime-tops">
      {list.map(([id, g]) => {
        const sorted = [...g.claims].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
        const team = sorted.filter((c) => c.rank !== null).length;
        const retired = isRetiredPokemonWork(id);
        return (
          <section key={id} className="card anime-top" aria-labelledby={`team-${id}`}>
            <div className="anime-top-head">
              <img src={g.image} alt="" width={46} height={46} loading="lazy" className="pokemon-head-img" />
              <h3 id={`team-${id}`}>{retired ? g.title : <Link to={workPath(id)}>{g.title}</Link>}</h3>
              <span className="tag">
                {team}/{TEAM_SIZE}
              </span>
              {retired ? <span className="tag tag-warn">Jeu retiré</span> : null}
            </div>
            {sorted.length ? (
              <ol className="char-row poke-row">
                {sorted.map((c) => {
                  const species = decodePokemonClaim(c.characterId).species;
                  const kind = kindLabel(pokemonKind(species));
                  return (
                    <li key={c.characterId} className={c.rank === null ? 'reserve' : undefined}>
                      <span className="rank-badge" title={slotLabel(c.rank)}>
                        {slotBadge(c.rank)}
                      </span>
                      <img src={spriteUrl(species)} alt="" width={70} height={70} loading="lazy" />
                      <span>
                        {c.characterName}
                        {c.rank === null ? <span className="small muted"> (réserve)</span> : kind ? <span className="small muted"> ({kind.toLowerCase()})</span> : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="small muted">Équipe à composer.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
