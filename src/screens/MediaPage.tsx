/**
 * Page d'une œuvre : infos AniList, ma liste vu / lu, ajout à un Top 10 et, pour un anime (ou un
 * manga ouvert : Gantz, JoJo parties 8 et 9), le top de personnages (un personnage n'appartient
 * qu'à une seule personne).
 */
import { Link, Navigate, useParams } from 'react-router';
import { getMedia } from '../anilist/client';
import { animeOfManga, franchiseSummary, getFranchise, getMangaWork, JOJO_TV_ID, type Franchise, type FranchisePart } from '../anilist/franchise';
import { openManga, openMangaAmong, type OpenManga } from '../domain/manga';
import { frenchInfos, frenchSummary, googleTranslateUrl } from '../anilist/french';
import { formatLabel, mediaStatusLabel } from '../anilist/map';
import { genreLabel } from '../domain/genres';
import type { MediaDetail, MediaRef, MediaType } from '../types';
import { ErrorBox, Loading, PageHeader, SkeletonGrid } from '../ui/components/basics';
import { mediaPath } from '../ui/components/media';
import { useData } from '../ui/useData';
import { useFranchiseCharacters } from '../ui/useFranchiseCharacters';
import { CharacterTop, LibraryControl, RankingControl } from '../ui/components/workControls';

// ---------------------------------------------------------------------------------------

/** Top de personnages d'un anime complet : la première saison et le manga d'abord, le reste à la demande. */
function AnimeCharacterTop({ anime, franchise }: { anime: MediaRef; franchise: Franchise }) {
  const chars = useFranchiseCharacters(franchise);
  return <CharacterTop anime={anime} chars={chars} source="AniList" />;
}

/** JoJo : les parties, chacune avec son propre top. */
function JojoParts({ parts, currentRootId }: { parts: FranchisePart[]; currentRootId: number }) {
  return (
    <nav className="card jojo-parts" aria-labelledby="jojo-parts-title">
      <h2 id="jojo-parts-title" className="card-title">
        JoJo, partie par partie
      </h2>
      <p className="small muted">Chaque partie a ses propres héros : un top par partie. Dans votre profil, ils sont tous réunis sous JoJo.</p>
      <ol className="part-list">
        {parts.map((p) => (
          <li key={p.rootId}>
            {p.rootId === currentRootId ? (
              <span className="part-current" aria-current="page">
                {p.label}
                {p.manga ? ' (manga)' : ''}
              </span>
            ) : (
              <Link to={`/${p.manga ? 'manga' : 'anime'}/${p.rootId}`}>
                {p.label}
                {p.manga ? ' (manga)' : ''}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Personnages d'un anime : réunis sur la première saison ; une saison suivante renvoie vers elle. */
function AnimeCharacters({ media, ref_ }: { media: MediaDetail; ref_: MediaRef }) {
  const franchise = useData<Franchise>(() => getFranchise(media.id), [media.id], { live: false });
  if (franchise.error) return <ErrorBox error={franchise.error} onRetry={franchise.reload} />;
  if (!franchise.data) return <SkeletonGrid count={6} label="Recherche des saisons…" />;
  const { rootId, seasons, title, parts } = franchise.data;
  // Gantz : l'anime n'adapte qu'une partie du manga ; le top se fait sur le manga.
  const toManga = openMangaAmong((franchise.data.sources ?? []).map((s) => s.id));
  if (toManga) {
    return (
      <section className="card card-accent stack" aria-labelledby="season-title">
        <h2 id="season-title" className="card-title">
          Personnages
        </h2>
        <p>Les personnages de {toManga.name} se choisissent sur le manga : l’anime n’en adapte qu’une partie. Ceux de l’anime y sont réunis avec ceux du manga.</p>
        <p>
          <Link className="btn btn-primary" to={`/manga/${toManga.id}`}>
            Choisir mes persos sur le manga {toManga.name}
          </Link>
        </p>
      </section>
    );
  }
  if (rootId !== media.id) {
    const root = seasons.find((s) => s.id === rootId);
    return (
      <>
        <section className="card card-accent stack" aria-labelledby="season-title">
          <h2 id="season-title" className="card-title">
            Personnages
          </h2>
          <p>
            {title
              ? `Cette saison fait partie de ${title} (${seasons.length} saisons). Les personnages se choisissent sur la partie entière, avec ceux de toutes ses saisons.`
              : `Cette saison fait partie d’un anime complet (${seasons.length} saisons et films). Les personnages se choisissent sur l’anime complet, avec ceux de toutes les saisons.`}
          </p>
          <p>
            <Link className="btn btn-primary" to={`/anime/${rootId}`}>
              Choisir mes persos sur {title ?? root?.title ?? 'l’anime complet'}
            </Link>
          </p>
        </section>
        {parts ? <JojoParts parts={parts} currentRootId={rootId} /> : null}
      </>
    );
  }
  const sources = franchise.data.sources ?? [];
  const sum = franchiseSummary(franchise.data);
  const head = sum.seasons ? (title ? `${title} : ${seasons.length} saisons réunies` : `Anime complet : ${sum.seasons} réunis`) : 'Personnages de l’anime';
  return (
    <>
      {parts ? <JojoParts parts={parts} currentRootId={rootId} /> : null}
      {seasons.length > 1 || sources.length ? (
        <details className="card seasons">
          <summary>{[head, sum.manga].filter(Boolean).join(', ')}</summary>
          <ol className="season-list">
            {seasons.map((s) => (
              <li key={s.id}>
                {s.id === media.id ? s.title : <Link to={`/anime/${s.id}`}>{s.title}</Link>}
                <span className="muted">
                  {' '}
                  · {formatLabel(s.format)}
                  {s.year ? ` ${s.year}` : ''}
                </span>
              </li>
            ))}
            {sources.map((s) => (
              <li key={s.id}>
                <Link to={`/manga/${s.id}`}>{s.title}</Link>
                <span className="muted">
                  {' '}
                  · {formatLabel(s.format)}
                  {s.year ? ` ${s.year}` : ''} (ses personnages sont inclus, même ceux des scans)
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {/* Une partie de JoJo est enregistrée sous son titre de partie (regroupement dans les profils). */}
      <AnimeCharacterTop anime={title ? { ...ref_, title } : ref_} franchise={franchise.data} />
    </>
  );
}

/** Manga ouvert (Gantz, JoJo parties 8 et 9) : son propre top, avec les personnages des anime qui l'adaptent. */
function OpenMangaCharacters({ media, ref_, open }: { media: MediaDetail; ref_: MediaRef; open: OpenManga }) {
  const work = useData<Franchise>(() => getMangaWork(media.id), [media.id], { live: false });
  // JoJo : la liste des parties (la chaîne des anime, gardée une semaine en cache).
  const jojo = useData(() => (open.jojoPart ? getFranchise(JOJO_TV_ID) : Promise.resolve(null)), [open.jojoPart], { live: false });
  if (work.error) return <ErrorBox error={work.error} onRetry={work.reload} />;
  if (!work.data) return <SkeletonGrid count={6} label="Chargement des personnages…" />;
  const adaptations = work.data.seasons.filter((s) => s.id !== media.id);
  return (
    <>
      {jojo.data?.parts ? <JojoParts parts={jojo.data.parts} currentRootId={media.id} /> : null}
      {adaptations.length ? (
        <details className="card seasons">
          <summary>Avec les personnages de l’anime ({adaptations.length})</summary>
          <ol className="season-list">
            {adaptations.map((s) => (
              <li key={s.id}>
                <Link to={`/anime/${s.id}`}>{s.title}</Link>
                <span className="muted">
                  {' '}
                  · {formatLabel(s.format)}
                  {s.year ? ` ${s.year}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {/* Une partie de JoJo est enregistrée sous son titre de partie (regroupement dans les profils). */}
      <AnimeCharacterTop anime={work.data.title ? { ...ref_, title: work.data.title } : ref_} franchise={work.data} />
    </>
  );
}

/** Manga : ses personnages se choisissent sur l'anime qui l'adapte (avec ceux du manga). */
function MangaCharacters({ media }: { media: MediaDetail }) {
  const anime = useData(() => animeOfManga(media.id), [media.id], { live: false });
  if (anime.error) return <ErrorBox error={anime.error} onRetry={anime.reload} />;
  if (anime.data === undefined) return <Loading label="Recherche de l’anime…" />;
  const f = anime.data;
  const name = f ? (f.title ?? f.seasons.find((s) => s.id === f.rootId)?.title ?? 'l’anime') : null;
  return (
    <section className="card card-accent stack" aria-labelledby="manga-chars-title">
      <h2 id="manga-chars-title" className="card-title">
        Personnages
      </h2>
      {f ? (
        <>
          <p>Les personnages de ce manga se choisissent sur son anime : ils y sont réunis avec ceux de toutes les saisons, même ceux qu’on ne voit que dans les scans.</p>
          <p>
            <Link className="btn btn-primary" to={`/anime/${f.rootId}`}>
              Choisir mes persos sur {name}
            </Link>
          </p>
        </>
      ) : (
        <p className="muted">Aucun anime n’adapte ce manga sur AniList : ses personnages ne se choisissent pas pour l’instant.</p>
      )}
    </section>
  );
}

function Detail({ media }: { media: MediaDetail }) {
  // Titre et présentation en français (Wikidata, Wikipédia), s'ils existent.
  const fr = useData(
    async () => {
      const info = (await frenchInfos(media.type === 'MANGA' ? 'MANGA' : 'ANIME', [media.id])).get(media.id);
      return { title: info?.title ?? null, summary: info?.article ? await frenchSummary(info.article) : null };
    },
    [media.type, media.id],
    { live: false },
  );
  const title = fr.data?.title ?? media.title;
  const original = [media.title, media.titleRomaji].find((t) => t !== title) ?? null;
  const ref: MediaRef = { id: media.id, type: media.type, title, image: media.image };
  const facts = [
    formatLabel(media.format),
    media.year,
    media.type === 'ANIME' && media.episodes ? `${media.episodes} épisodes` : null,
    media.type === 'MANGA' && media.chapters ? `${media.chapters} chapitres` : null,
    mediaStatusLabel(media.status),
    media.score ? `${media.score} % sur AniList` : null,
  ].filter(Boolean);
  return (
    <>
      <div className="media-hero">
        <img className="media-cover" src={media.image} alt="" width={230} height={325} />
        <div className="stack">
          <PageHeader title={title} subtitle={original ?? undefined} />
          {facts.length ? <p className="muted">{facts.join(' · ')}</p> : null}
          {media.genres.length ? (
            <ul className="chips" aria-label="Genres">
              {media.genres.map((g) => (
                <li key={g} className="chip">
                  <Link to={`/explorer?${media.type === 'MANGA' ? 'type=manga&' : ''}genre=${encodeURIComponent(g)}`}>{genreLabel(g)}</Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="two-cols">
        <LibraryControl media={ref} total={media.type === 'ANIME' ? media.episodes : media.chapters} />
        <RankingControl media={ref} genres={media.genres} />
      </div>
      {fr.data?.summary ? (
        <section className="card" aria-labelledby="presentation-title">
          <h2 id="presentation-title" className="card-title">
            Présentation
          </h2>
          <p>{fr.data.summary.text}</p>
          <p className="small muted">
            Source :{' '}
            <a href={fr.data.summary.url} target="_blank" rel="noopener noreferrer">
              Wikipédia<span className="sr-only"> (nouvel onglet)</span>
            </a>{' '}
            (texte sous licence CC BY-SA 4.0). Il peut présenter l’œuvre d’origine (le manga, la série) plutôt que cette saison.
          </p>
        </section>
      ) : null}
      {media.description ? (
        <details className="card synopsis">
          <summary>{fr.data?.summary ? 'Résumé détaillé (en anglais)' : 'Résumé (en anglais : pas de version française trouvée)'}</summary>
          <p className="pre-line" lang="en">
            {media.description}
          </p>
          <a className="btn btn-secondary btn-sm" href={googleTranslateUrl(media.description)} target="_blank" rel="noopener noreferrer">
            Traduire en français avec Google Traduction<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </details>
      ) : null}
      {media.type === 'ANIME' ? <AnimeCharacters media={media} ref_={ref} /> : openManga(media.id) ? <OpenMangaCharacters media={media} ref_={ref} open={openManga(media.id) as OpenManga} /> : <MangaCharacters media={media} />}
    </>
  );
}

export default function MediaPage({ type }: { type: MediaType }) {
  const { id = '' } = useParams();
  const mediaId = Number(id);
  const detail = useData(() => (Number.isInteger(mediaId) && mediaId > 0 ? getMedia(mediaId) : Promise.resolve(null)), [mediaId], { live: false });
  if (detail.error) {
    return (
      <>
        <PageHeader title={type === 'ANIME' ? 'Anime' : 'Manga'} />
        <ErrorBox error={detail.error} onRetry={detail.reload} />
      </>
    );
  }
  // En passant d'une œuvre à l'autre, les données de la précédente restent le temps du chargement :
  // on attend, sinon on comparerait le type de l'ancienne œuvre (anime → manga renverrait à l'anime).
  if (detail.loading || (detail.data && detail.data.id !== mediaId)) return <Loading label="Chargement depuis AniList…" />;
  if (!detail.data) {
    return (
      <>
        <PageHeader title="Œuvre introuvable" />
        <p>Cette œuvre n’existe pas sur AniList, ou elle est réservée aux adultes.</p>
        <Link to="/explorer">Explorer</Link>
      </>
    );
  }
  if (detail.data.type !== type) return <Navigate to={mediaPath(detail.data)} replace />;
  return <Detail key={detail.data.id} media={detail.data} />;
}
