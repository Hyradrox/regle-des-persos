/**
 * Page d'un membre : ses personnages, ses tops 10, sa liste (lecture seule), avec sa bannière et son
 * thème, triés par sujet (`?sujet=`, au départ celui de l'application). `?apercu=1` sur sa propre
 * page : la montre telle que la famille la voit.
 */
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useSession } from '../backend/context';
import { rankingLabel, rankingUniverse } from '../domain/rules';
import { isUniverse, UNIVERSES, universeOf, type Universe } from '../domain/universe';
import { SubjectFilter, useUniverse } from '../ui/universe';
import type { RankingKey } from '../types';
import { Avatar, ErrorBox, Loading, PageHeader, ProfileBanner, Tabs } from '../ui/components/basics';
import { useData } from '../ui/useData';
import { LibraryFilters, LibraryList, libraryOfUniverse, librarySummary, useLibraryFilters } from './Library';
import { RankingView, SubjectCharacters } from './Tops';

export default function MemberPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { backend, me, memberById } = useSession();
  const member = memberById.get(id);
  const tab = (['persos', 'top10', 'liste'] as const).find((t) => t === params.get('onglet')) ?? 'persos';
  const preview = params.get('apercu') === '1' && id === me.id;
  // Ma page vue par moi (hors aperçu) : « (vous) », pas de bouton « Défier ».
  const mine = id === me.id && !preview;
  // Sujet affiché sur cette page (au départ, celui de l'application) ; gardé dans l'adresse.
  const { universe } = useUniverse();
  const asked = params.get('sujet');
  const subject: Universe = isUniverse(asked) ? asked : universe;
  const q = (onglet?: string, sujet: Universe = subject) => {
    const p = new URLSearchParams();
    if (onglet) p.set('onglet', onglet);
    if (sujet !== universe) p.set('sujet', sujet);
    if (preview) p.set('apercu', '1');
    return p.size ? `?${p}` : '';
  };
  const { type, status } = useLibraryFilters();
  const data = useData(
    async () => {
      const [claims, tops, rankings, library, topChars] = await Promise.all([backend.claimsOf(id), backend.topsOf(id), backend.rankingsOf(id), backend.libraryOf(id), backend.topCharactersOf(id).catch(() => [])]);
      return { claims, tops, rankings, library, topChars };
    },
    [backend, id],
  );

  if (!member) {
    return (
      <>
        <PageHeader title="Membre introuvable" />
        <Link to="/famille">Retour à la famille</Link>
      </>
    );
  }
  const lists = data.data ? (Object.entries(data.data.rankings) as [RankingKey, NonNullable<(typeof data.data.rankings)[RankingKey]>][]).filter(([k, l]) => l.length && rankingUniverse(k) === subject) : [];
  const library = data.data ? libraryOfUniverse(data.data.library, subject) : [];
  // Nombre de personnages par sujet (affiché dans le tri).
  const allClaims = data.data?.claims;
  const counts = allClaims ? Object.fromEntries(UNIVERSES.map((u) => [u.id, allClaims.filter((c) => universeOf(c.animeId) === u.id).length])) : undefined;
  const claimsCount = counts?.[subject];
  const order = (k: string) => (k === 'anime' ? 0 : k === 'manga' ? 1 : k === 'all' ? 2 : 3);

  return (
    <>
      {preview ? (
        <p className="notice preview-notice" role="status">
          <span>
            <strong>Aperçu</strong> : votre page telle que la famille la voit.
          </span>
          <Link className="btn btn-primary btn-sm" to="/profil">
            Revenir à mon profil
          </Link>
        </p>
      ) : null}
      <ProfileBanner banner={member.banner} />
      <div className="member-head">
        <Avatar member={member} size={72} />
        <PageHeader title={mine ? `${member.displayName} (vous)` : member.displayName} subtitle={data.data ? librarySummary(library, subject) : undefined} />
      </div>
      {preview ? (
        <p>
          <span className="btn btn-secondary btn-sm" aria-disabled="true" title="Les autres membres voient ce bouton.">
            Défier {member.displayName}
          </span>
        </p>
      ) : !mine ? (
        <p>
          <Link className="btn btn-secondary btn-sm" to={`/duels/nouveau?adversaire=${member.id}`}>
            Défier {member.displayName}
          </Link>
        </p>
      ) : null}
      <SubjectFilter label="Voir :" value={subject} counts={counts} onChange={(u) => navigate(`/membre/${id}${q(tab === 'persos' ? undefined : tab, u as Universe)}`, { replace: true })} />
      <Tabs
        label="Sections"
        items={[
          { to: `/membre/${id}${q()}`, label: subject === 'pokemon' ? 'Équipes' : 'Personnages', current: tab === 'persos', count: claimsCount },
          { to: `/membre/${id}${q('top10')}`, label: 'Tops 10', current: tab === 'top10', count: lists.length },
          { to: `/membre/${id}${q('liste')}`, label: 'Liste', current: tab === 'liste', count: data.data ? library.length : undefined },
        ]}
      />
      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : tab === 'persos' ? (
        <SubjectCharacters universe={subject} claims={data.data.claims} tops={data.data.tops} topChars={data.data.topChars} editable={false} />
      ) : tab === 'top10' ? (
        lists.length ? (
          lists
            .sort((x, y) => order(x[0]) - order(y[0]) || x[0].localeCompare(y[0]))
            .map(([k, l]) => (
              <section key={k} aria-labelledby={`l-${k}`}>
                <h2 id={`l-${k}`}>{rankingLabel(k)}</h2>
                <RankingView entries={l} />
              </section>
            ))
        ) : (
          <p className="muted">Aucune liste Top 10 pour l’instant.</p>
        )
      ) : (
        <>
          <LibraryFilters entries={library} universe={subject} />
          <LibraryList entries={library.filter((e) => (!type || e.type === type) && (!status || e.status === status))} editable={false} />
        </>
      )}
    </>
  );
}
