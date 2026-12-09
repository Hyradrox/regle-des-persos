/**
 * Genres d'AniList (GenreCollection), avec leur nom français. « Hentai » est exclu :
 * l'application est familiale et toutes les requêtes demandent `isAdult: false`.
 */
export const GENRES: readonly { id: string; label: string }[] = [
  { id: 'Action', label: 'Action' },
  { id: 'Adventure', label: 'Aventure' },
  { id: 'Comedy', label: 'Comédie' },
  { id: 'Drama', label: 'Drame' },
  { id: 'Ecchi', label: 'Ecchi' },
  { id: 'Fantasy', label: 'Fantasy' },
  { id: 'Horror', label: 'Horreur' },
  { id: 'Mahou Shoujo', label: 'Magical girl' },
  { id: 'Mecha', label: 'Mecha' },
  { id: 'Music', label: 'Musique' },
  { id: 'Mystery', label: 'Mystère' },
  { id: 'Psychological', label: 'Psychologique' },
  { id: 'Romance', label: 'Romance' },
  { id: 'Sci-Fi', label: 'Science-fiction' },
  { id: 'Slice of Life', label: 'Tranche de vie' },
  { id: 'Sports', label: 'Sport' },
  { id: 'Supernatural', label: 'Surnaturel' },
  { id: 'Thriller', label: 'Thriller' },
];

export const GENRE_IDS: ReadonlySet<string> = new Set(GENRES.map((g) => g.id));

export function genreLabel(id: string): string {
  return GENRES.find((g) => g.id === id)?.label ?? id;
}
