/** Cartes d'œuvres et de personnages, recherche d'œuvre pour remplir une liste. */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { searchMedia, type MediaCardInfo } from '../../anilist/client';
import { formatLabel } from '../../anilist/map';
import { useSession } from '../../backend/context';
import { workPath } from '../../domain/universe';
import { searchGames } from '../../jeux/client';
import { loadPokemon, pokemonGameRef } from '../../pokemon';
import type { MediaRef, MediaType } from '../../types';
import { useData, useDebounced } from '../useData';
import { useFrenchTitles } from '../useFrench';
import { ErrorBox, Loading } from './basics';

export function mediaPath(m: Pick<MediaRef, 'id' | 'type'>): string {
  return workPath(m.id, m.type);
}

/** « (anime) », « (manga) », « (jeu) », « (jeu Pokémon) » pour les lecteurs d'écran. */
const TYPE_LABEL: Record<MediaType, string> = { ANIME: 'anime', MANGA: 'manga', JEU: 'jeu', POKEJEU: 'jeu Pokémon' };

export function MediaCard({ media, extra }: { media: MediaRef & Partial<Pick<MediaCardInfo, 'format' | 'year' | 'score'>>; extra?: ReactNode }) {
  const meta = [media.type === 'MANGA' ? 'Manga' : null, formatLabel(media.format ?? null) || null, media.year ?? null].filter(Boolean).join(' · ');
  return (
    <article className="media-card">
      <Link to={mediaPath(media)} className="media-link">
        <span className="media-poster">
          <img src={media.image} alt="" loading="lazy" width={230} height={325} />
          {media.score ? (
            <span className="score-chip">
              <span aria-hidden="true">★</span> {media.score}
              <span className="sr-only">{media.type === 'JEU' ? ' sur 100 (IGDB)' : ' % sur AniList'}</span>
            </span>
          ) : null}
        </span>
        <span className="media-title">{media.title}</span>
      </Link>
      {meta ? <span className="media-meta">{meta}</span> : null}
      {extra}
    </article>
  );
}

export function MediaGrid({ children }: { children: ReactNode }) {
  return <div className="media-grid">{children}</div>;
}

/** Petite vignette d'œuvre en ligne (listes). */
export function MediaLine({ media, children, rank }: { media: MediaRef; children?: ReactNode; rank?: number }) {
  return (
    <div className="media-line">
      {rank !== undefined ? <span className="rank-badge">{rank}</span> : null}
      <img src={media.image} alt="" loading="lazy" width={46} height={65} />
      <Link to={mediaPath(media)} className="media-line-title">
        {media.title}
        <span className="sr-only"> ({TYPE_LABEL[media.type]})</span>
      </Link>
      {media.type === 'MANGA' ? <span className="tag">Manga</span> : null}
      <div className="media-line-actions">{children}</div>
    </div>
  );
}

export function CharacterCard({ image, name, children, highlight, badge }: { image: string; name: string; children?: ReactNode; highlight?: string; badge?: ReactNode }) {
  return (
    <article className={`char-card${highlight ? ' char-taken' : ''}`} style={highlight ? ({ '--member': highlight } as React.CSSProperties) : undefined}>
      <span className="char-visual">
        <img src={image} alt="" loading="lazy" width={150} height={210} />
        {badge ? <span className="char-badge">{badge}</span> : null}
        <h3 className="char-name">{name}</h3>
      </span>
      <span className="char-body">{children}</span>
    </article>
  );
}

/**
 * Recherche d'une œuvre pour l'ajouter quelque part (liste Top 10, liste vu / lu).
 * `types` : types proposés ; `exclude` : identifiants déjà présents ; `genre` : limite à un genre.
 */
export function MediaPicker({ types, onPick, exclude, label, genre }: { types: MediaType[]; onPick: (m: MediaRef) => void; exclude: Set<number>; label: string; genre?: string }) {
  const { backend } = useSession();
  const [type, setType] = useState<MediaType>(types[0]);
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim(), 450);
  // AniList (anime, manga), IGDB (jeux) ou la liste des jeux Pokémon.
  const res = useData(
    async () => {
      if (search.length < 2) return null;
      if (type === 'JEU') return { items: await searchGames((r) => backend.jeux(r), search) };
      if (type === 'POKEJEU') {
        const data = await loadPokemon();
        const needle = search.toLowerCase();
        return { items: data.games.filter((g) => g.name.toLowerCase().includes(needle)).map((g) => ({ ...pokemonGameRef(g), year: g.year })) };
      }
      return searchMedia({ type, search, genre });
    },
    [search, type, genre],
    { live: false },
  );
  const french = useFrenchTitles(res.data?.items.slice(0, 8) ?? []);
  return (
    <div className="picker">
      <div className="picker-bar">
        {types.length > 1 ? (
          <select aria-label="Type d’œuvre" value={type} onChange={(e) => setType(e.target.value as MediaType)}>
            <option value="ANIME">Anime</option>
            <option value="MANGA">Manga</option>
          </select>
        ) : null}
        <input type="search" aria-label={label} placeholder={label} value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} />
      </div>
      {search.length >= 2 ? (
        res.error ? (
          <ErrorBox error={res.error} onRetry={res.reload} />
        ) : res.loading || !res.data ? (
          <Loading label="Recherche…" />
        ) : res.data.items.length ? (
          <ul className="picker-results">
            {res.data.items.slice(0, 8).map((raw) => {
              const m = { ...raw, title: french(raw) };
              return (
              <li key={m.id}>
                <img src={m.image} alt="" width={34} height={48} loading="lazy" />
                <span className="picker-title">
                  {m.title}
                  {m.year ? <span className="muted"> ({m.year})</span> : null}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={exclude.has(m.id)} onClick={() => onPick({ id: m.id, type: m.type, title: m.title, image: m.image })}>
                  {exclude.has(m.id) ? 'Déjà là' : 'Ajouter'}
                  <span className="sr-only"> {m.title}</span>
                </button>
              </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">Aucun résultat.</p>
        )
      ) : (
        <p className="small muted">Tapez au moins 2 lettres.</p>
      )}
    </div>
  );
}
