/** Mes tops : mes personnages (par anime) et mes listes Top 10 (anime, manga, tout confondu, par genre). */
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSession } from '../backend/context';
import { GENRES } from '../domain/genres';
import { isJojoTitle, jojoSection, JOJO_NAME } from '../domain/jojo';
import { errorMessage, move, rankingKeysOf, rankingKeyValid, rankingLabel, rankingUniverse, RANKING_SIZE } from '../domain/rules';
import type { AnimeTop, Claim, MediaRef, MediaType, RankingEntry, RankingKey, TopCharacter } from '../types';
import { EmptyState, ErrorBox, Loading, PageHeader, plural, Tabs } from '../ui/components/basics';
import { useToast } from '../ui/components/feedback';
import { MediaLine, MediaPicker } from '../ui/components/media';
import { useData } from '../ui/useData';
import { TopCharactersView } from './Tournoi';
import { universeOf, workPath, type Universe } from '../domain/universe';
import { useUniverse } from '../ui/universe';
import { PokemonTeams } from './pokemon/PokemonTeams';

interface TopGroup {
  animeId: number;
  title: string;
  image: string;
  size: number | null;
  claims: Claim[];
}

/** Les personnages d'un top : classés, puis la réserve. */
function TopCharacters({ g }: { g: TopGroup }) {
  const ranked = g.claims.filter((c) => c.rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const reserve = g.claims.filter((c) => c.rank === null);
  if (!ranked.length && !reserve.length) return <p className="small muted">Top choisi, aucun personnage encore.</p>;
  return (
    <ol className="char-row">
      {ranked.map((c) => (
        <li key={c.characterId}>
          <span className="rank-badge">{c.rank}</span>
          <img src={c.characterImage} alt="" width={70} height={98} loading="lazy" />
          <span>{c.characterName}</span>
        </li>
      ))}
      {reserve.map((c) => (
        <li key={c.characterId} className="reserve">
          <span className="rank-badge">R</span>
          <img src={c.characterImage} alt="" width={70} height={98} loading="lazy" />
          <span>
            {c.characterName} <span className="small muted">(réserve)</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** JoJo : une seule carte, avec les personnages de chaque partie. */
function JojoCard({ groups }: { groups: TopGroup[] }) {
  const parts = groups.map((g) => ({ g, ...jojoSection(g.title) })).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  const count = groups.reduce((n, g) => n + g.claims.length, 0);
  return (
    <section className="card anime-top jojo-top" aria-labelledby="at-jojo">
      <div className="anime-top-head">
        <img src={parts[0].g.image} alt="" width={46} height={65} loading="lazy" />
        <h3 id="at-jojo">{JOJO_NAME}</h3>
        <span className="tag">
          {plural(parts.length, 'partie', 'parties')} · {plural(count, 'perso', 'persos')}
        </span>
      </div>
      {parts.map(({ g, label }) => (
        <section key={g.animeId} className="jojo-part" aria-labelledby={`at-${g.animeId}`}>
          <h4 id={`at-${g.animeId}`} className="jojo-part-title">
            <Link to={workPath(g.animeId)}>{label}</Link>
            {g.size ? <span className="tag">Top {g.size}</span> : null}
          </h4>
          <TopCharacters g={g} />
        </section>
      ))}
    </section>
  );
}

/**
 * Personnages d'un membre, regroupés par anime (aussi utilisé sur la page d'un membre).
 * Les parties de JoJo sont réunies dans une seule carte.
 */
export function CharacterTops({ claims, tops, editable }: { claims: Claim[]; tops: AnimeTop[]; editable: boolean }) {
  const groups = new Map<number, TopGroup>();
  for (const t of tops) groups.set(t.animeId, { animeId: t.animeId, title: t.animeTitle, image: t.animeImage, size: t.size, claims: [] });
  for (const c of claims) {
    const g = groups.get(c.animeId) ?? { animeId: c.animeId, title: c.animeTitle, image: c.animeImage, size: null, claims: [] };
    g.claims.push(c);
    groups.set(c.animeId, g);
  }
  const shown = [...groups.values()].filter((g) => g.claims.length || editable);
  if (!shown.length) {
    return (
      <EmptyState action={editable ? <Link className="btn btn-primary" to="/explorer">Explorer</Link> : undefined}>
        {editable ? 'Aucun personnage pour l’instant. Ouvrez une œuvre, choisissez la taille de votre top, puis vos personnages.' : 'Aucun personnage pour l’instant.'}
      </EmptyState>
    );
  }
  const jojo = shown.filter((g) => isJojoTitle(g.title));
  const cards: { title: string; node: ReactNode }[] = shown
    .filter((g) => !isJojoTitle(g.title))
    .map((g) => ({
      title: g.title,
      node: (
        <section key={g.animeId} className="card anime-top" aria-labelledby={`at-${g.animeId}`}>
          <div className="anime-top-head">
            <img src={g.image} alt="" width={46} height={65} loading="lazy" />
            <h3 id={`at-${g.animeId}`}>
              <Link to={workPath(g.animeId)}>{g.title}</Link>
            </h3>
            {g.size ? <span className="tag">Top {g.size}</span> : null}
          </div>
          <TopCharacters g={g} />
        </section>
      ),
    }));
  if (jojo.length) cards.push({ title: JOJO_NAME, node: <JojoCard key="jojo" groups={jojo} /> });
  return <div className="anime-tops">{cards.sort((a, b) => a.title.localeCompare(b.title)).map((c) => c.node)}</div>;
}

/** Une liste Top 10 en lecture (page d'un membre). */
export function RankingView({ entries }: { entries: RankingEntry[] }) {
  return (
    <ol className="ranking">
      {entries.map((e) => (
        <li key={e.id}>
          <MediaLine media={e} rank={e.rank} />
        </li>
      ))}
    </ol>
  );
}

function RankingEditor({ listKey, entries }: { listKey: RankingKey; entries: RankingEntry[] }) {
  const { backend } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const types: MediaType[] = listKey === 'anime' ? ['ANIME'] : listKey === 'manga' ? ['MANGA'] : listKey === 'jeux' ? ['JEU'] : listKey === 'pokemon' ? ['POKEJEU'] : ['ANIME', 'MANGA'];
  const genre = listKey.startsWith('genre:') ? listKey.slice(6) : undefined;

  const save = async (items: MediaRef[], ok?: string) => {
    setBusy(true);
    try {
      await backend.setRanking(listKey, items);
      if (ok) toast(ok);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {entries.length ? (
        <ol className="ranking">
          {entries.map((e, i) => (
            <li key={e.id}>
              <MediaLine media={e} rank={i + 1}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy || i === 0} onClick={() => void save(move(entries, i, -1))} aria-label={`Monter ${e.title}`}>
                  ↑
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy || i === entries.length - 1} onClick={() => void save(move(entries, i, 1))} aria-label={`Descendre ${e.title}`}>
                  ↓
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void save(entries.filter((x) => x.id !== e.id), 'Retiré.')}>
                  Retirer<span className="sr-only"> {e.title}</span>
                </button>
              </MediaLine>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Liste vide.</p>
      )}
      {entries.length < RANKING_SIZE ? (
        <section className="card" aria-labelledby="add-title">
          <h3 id="add-title" className="small-title">
            Ajouter (place n°{entries.length + 1})
          </h3>
          <MediaPicker
            key={listKey}
            types={types}
            genre={genre}
            label={genre ? 'Chercher une œuvre de ce genre' : 'Chercher une œuvre'}
            exclude={new Set(entries.map((e) => e.id))}
            onPick={(m) => void save([...entries, m], `${m.title} ajouté (n°${entries.length + 1}).`)}
          />
        </section>
      ) : (
        <p className="notice">Liste complète ({RANKING_SIZE} œuvres). Retirez-en une pour en ajouter une autre.</p>
      )}
    </div>
  );
}

/**
 * Un sujet : son Top 10 de tous les temps (tournoi), puis ses personnages par œuvre (anime, jeux)
 * ou ses équipes par jeu (Pokémon). Aussi utilisé sur la page d'un membre.
 */
export function SubjectCharacters({ universe, claims, tops, topChars, editable }: { universe: Universe; claims: Claim[]; tops: AnimeTop[]; topChars: TopCharacter[]; editable: boolean }) {
  const mine = claims.filter((c) => universeOf(c.animeId) === universe);
  const myTops = tops.filter((t) => universeOf(t.animeId) === universe);
  const top10 = topChars.filter((e) => universeOf(e.characterId) === universe).sort((a, b) => a.rank - b.rank);
  const what = universe === 'pokemon' ? 'Pokémon' : 'personnages';
  const title = `${editable ? 'Mon ' : ''}Top 10${universe === 'pokemon' ? ' Pokémon' : ''} de tous les temps`;
  return (
    <>
      {editable || top10.length ? (
        <section className="card" aria-labelledby="alltime-title">
          <h2 id="alltime-title" className="card-title">
            {title.charAt(0).toUpperCase() + title.slice(1)}
          </h2>
          {top10.length ? (
            <TopCharactersView entries={top10} />
          ) : (
            <p className="muted">{mine.length >= 2 ? `Pas encore de Top 10 : faites s’affronter vos ${what} dans le tournoi.` : `Choisissez au moins 2 ${what}, puis lancez le tournoi.`}</p>
          )}
          {editable ? (
            <p>
              <Link className="btn btn-secondary btn-sm" to="/tournoi">
                {top10.length ? 'Refaire le tournoi' : 'Lancer le tournoi'}
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}
      {universe === 'pokemon' ? <PokemonTeams claims={mine} tops={myTops} editable={editable} /> : <CharacterTops claims={mine} tops={myTops} editable={editable} />}
    </>
  );
}

export default function Tops() {
  const { backend, me } = useSession();
  const { universe } = useUniverse();
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') === 'top10' ? 'top10' : 'persos';
  // Listes Top 10 du sujet choisi (une liste d'un autre sujet dans l'adresse : la première du sujet).
  const keys = rankingKeysOf(universe);
  const raw = params.get('liste') ?? keys[0];
  const listKey: RankingKey = rankingKeyValid(raw) && rankingUniverse(raw) === universe ? raw : keys[0];
  const data = useData(
    async () => {
      // Top 10 personnages : facultatif (la base peut ne pas encore avoir la table).
      const [claims, tops, rankings, topChars] = await Promise.all([backend.claimsOf(me.id), backend.topsOf(me.id), backend.rankingsOf(me.id), backend.topCharactersOf(me.id).catch(() => [])]);
      return { claims, tops, rankings, topChars };
    },
    [backend, me.id],
  );
  const setList = (key: string) => setParams({ onglet: 'top10', liste: key }, { replace: true });

  return (
    <>
      <PageHeader title="Mes tops" />
      <Tabs
        label="Sections"
        items={[
          { to: '/tops', label: universe === 'pokemon' ? 'Mes équipes' : 'Mes personnages', current: tab === 'persos', count: data.data?.claims.filter((c) => universeOf(c.animeId) === universe).length },
          { to: `/tops?onglet=top10&liste=${encodeURIComponent(listKey)}`, label: 'Mes tops 10', current: tab === 'top10' },
        ]}
      />
      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : tab === 'persos' ? (
        <SubjectCharacters universe={universe} claims={data.data.claims} tops={data.data.tops} topChars={data.data.topChars} editable />
      ) : (
        <>
          <div className="list-picker" role="group" aria-label="Choix de la liste">
            {keys.map((k) => (
              <button key={k} type="button" className={`chip-btn${listKey === k ? ' on' : ''}`} aria-pressed={listKey === k} onClick={() => setList(k)}>
                {rankingLabel(k)} <span className="tab-count">{data.data?.rankings[k]?.length ?? 0}</span>
              </button>
            ))}
            {universe === 'anime' ? (
              <>
                <label className="sr-only" htmlFor="genre-list">
                  Top 10 par genre
                </label>
                <select id="genre-list" value={listKey.startsWith('genre:') ? listKey : ''} onChange={(e) => e.target.value && setList(e.target.value)}>
                  <option value="">Top 10 par genre…</option>
                  {GENRES.map((g) => (
                    <option key={g.id} value={`genre:${g.id}`}>
                      {g.label} ({data.data?.rankings[`genre:${g.id}`]?.length ?? 0})
                    </option>
                  ))}
                </select>
              </>
            ) : null}
          </div>
          <h2>{rankingLabel(listKey)}</h2>
          <RankingEditor key={listKey} listKey={listKey} entries={data.data.rankings[listKey] ?? []} />
        </>
      )}
    </>
  );
}
