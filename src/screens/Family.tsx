/** La famille : chaque membre, ses chiffres, lien vers ses tops et sa liste. */
import { Link } from 'react-router';
import { useSession } from '../backend/context';
import { Avatar, ErrorBox, Loading, MemberName, PageHeader } from '../ui/components/basics';
import { useData } from '../ui/useData';
import { duelRecord } from './Duels';

export default function Family() {
  const { backend, members, me } = useSession();
  const data = useData(
    async () => {
      const [duels, stats] = await Promise.all([
        backend.listDuels(),
        Promise.all(
          members.map(async (m) => {
            const [claims, library] = await Promise.all([backend.claimsOf(m.id), backend.libraryOf(m.id)]);
            return { id: m.id, characters: claims.length, seen: library.filter((e) => e.status === 'termine').length };
          }),
        ),
      ]);
      return { duels, stats: new Map(stats.map((s) => [s.id, s])) };
    },
    [backend, members.map((m) => m.id).join(',')],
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
            const r = duelRecord(data.data?.duels ?? [], m.id);
            return (
              <li key={m.id}>
                <Link to={`/membre/${m.id}`} className="member-card">
                  <Avatar member={m} size={64} />
                  <span className="member-card-name">
                    <MemberName member={m} />
                    {m.id === me.id ? <span className="small muted"> (vous)</span> : null}
                  </span>
                  <span className="small">
                    {s?.characters ?? 0} personnage{(s?.characters ?? 0) > 1 ? 's' : ''} · {s?.seen ?? 0} œuvre{(s?.seen ?? 0) > 1 ? 's' : ''} vue{(s?.seen ?? 0) > 1 ? 's' : ''} ou lue{(s?.seen ?? 0) > 1 ? 's' : ''}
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
