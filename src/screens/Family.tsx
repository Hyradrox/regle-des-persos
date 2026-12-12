/** La famille : chaque membre, ses chiffres dans le sujet choisi, lien vers ses tops et sa liste. */
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { Avatar, ErrorBox, Loading, MemberName, PageHeader } from '../ui/components/basics';
import { universeOf, universeTypes } from '../domain/universe';
import { useData } from '../ui/useData';
import { useUniverse } from '../ui/universe';
import { duelRecord } from './Duels';

export default function Family() {
  const { backend, members, me } = useSession();
  const { universe } = useUniverse();
  const types = universeTypes(universe);
  const data = useData(
    async () => {
      const [duels, stats] = await Promise.all([
        backend.listDuels(),
        Promise.all(
          members.map(async (m) => {
            const [claims, library] = await Promise.all([backend.claimsOf(m.id), backend.libraryOf(m.id)]);
            return {
              id: m.id,
              characters: claims.filter((c) => universeOf(c.animeId) === universe).length,
              seen: library.filter((e) => e.status === 'termine' && types.includes(e.type)).length,
            };
          }),
        ),
      ]);
      return { duels, stats: new Map(stats.map((s) => [s.id, s])) };
    },
    [backend, members.map((m) => m.id).join(','), universe],
  );

  return (
    <>
      <PageHeader title="La famille" subtitle="Les tops et les listes de chacun." />
      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : (
        <ul className="member-grid">
          {members.map((m) => {
            const s = data.data?.stats.get(m.id);
            const r = duelRecord((data.data?.duels ?? []).filter((d) => universeOf(d.challengerCharacter.id) === universe), m.id);
            const n = s?.characters ?? 0;
            const seen = s?.seen ?? 0;
            return (
              <li key={m.id}>
                <Link to={`/membre/${m.id}`} className="member-card">
                  <Avatar member={m} size={64} />
                  <span className="member-card-name">
                    <MemberName member={m} />
                    {m.id === me.id ? <span className="small muted"> (vous)</span> : null}
                  </span>
                  <span className="small">
                    {universe === 'pokemon' ? `${n} Pokémon` : `${n} personnage${n > 1 ? 's' : ''}`} ·{' '}
                    {universe === 'anime' ? `${seen} œuvre${seen > 1 ? 's' : ''} vue${seen > 1 ? 's' : ''} ou lue${seen > 1 ? 's' : ''}` : `${seen} jeu${seen > 1 ? 'x' : ''} fini${seen > 1 ? 's' : ''}`}
                  </span>
                  <span className="small muted">
                    Duels : {r.wins} victoire{r.wins > 1 ? 's' : ''}, {r.losses} défaite{r.losses > 1 ? 's' : ''}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
