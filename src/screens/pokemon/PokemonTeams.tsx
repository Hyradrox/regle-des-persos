/** Équipes Pokémon d'un membre, jeu par jeu (profil, page d'un membre). */
import { Link } from 'react-router';
import { LEGENDARY_RANK, MYTHICAL_RANK, slotBadge, slotLabel, spriteUrl } from '../../domain/pokemon';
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
        {editable ? 'Aucune équipe pour l’instant. Choisissez un jeu, puis vos 6 Pokémon, un légendaire et un fabuleux.' : 'Aucune équipe pour l’instant.'}
      </EmptyState>
    );
  }
  return (
    <div className="anime-tops">
      {list.map(([id, g]) => {
        const sorted = [...g.claims].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
        const team = sorted.filter((c) => c.rank !== null && c.rank <= 6).length;
        return (
          <section key={id} className="card anime-top" aria-labelledby={`team-${id}`}>
            <div className="anime-top-head">
              <img src={g.image} alt="" width={46} height={46} loading="lazy" className="pokemon-head-img" />
              <h3 id={`team-${id}`}>
                <Link to={workPath(id)}>{g.title}</Link>
              </h3>
              <span className="tag">
                {team}/6
                {sorted.some((c) => c.rank === LEGENDARY_RANK) ? ' + L' : ''}
                {sorted.some((c) => c.rank === MYTHICAL_RANK) ? ' + F' : ''}
              </span>
            </div>
            {sorted.length ? (
              <ol className="char-row poke-row">
                {sorted.map((c) => (
                  <li key={c.characterId} className={c.rank === null ? 'reserve' : undefined}>
                    <span className="rank-badge" title={slotLabel(c.rank)}>
                      {slotBadge(c.rank)}
                    </span>
                    <img src={spriteUrl(decodePokemonClaim(c.characterId).species)} alt="" width={70} height={70} loading="lazy" />
                    <span>
                      {c.characterName}
                      {c.rank === null ? <span className="small muted"> (réserve)</span> : c.rank > 6 ? <span className="small muted"> ({slotLabel(c.rank)})</span> : null}
                    </span>
                  </li>
                ))}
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
