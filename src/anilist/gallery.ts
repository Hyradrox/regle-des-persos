/**
 * Images liées à un personnage, pour l'avatar et la bannière. AniList n'a qu'une image par
 * personnage ; on y ajoute les couvertures et bannières des œuvres où il apparaît (souvent avec
 * lui dessus : à recadrer) et, pour la bannière, des scènes d'épisodes. Ces scènes sont des
 * miniatures que la plateforme de streaming fournit à AniList, hébergées par Crunchyroll : c'est la
 * seule adresse d'images acceptée en dehors d'AniList, et seulement pour la bannière.
 */
import { validBannerUrl, validImageUrl } from '../domain/profile';
import { gql } from './client';
import { displayTitle, type RawTitle } from './map';

const WEEK = 7 * 24 * 3600_000;
const MAX_SCENES = 40;

export interface GalleryWork {
  id: number;
  type: 'ANIME' | 'MANGA';
  title: string;
  /** Titres romaji et anglais (pour trouver le wiki de fans de l'œuvre). */
  titles: string[];
  cover: string | null;
  banner: string | null;
  scenes: { title: string; image: string }[];
}

export interface CharacterGallery {
  image: string | null;
  /** Nom complet puis autres noms (pour trouver sa page dans un wiki de fans). */
  names: string[];
  works: GalleryWork[];
}

const GALLERY_QUERY = `query ($id: Int) {
  Character(id: $id) {
    id
    name { full alternative }
    image { large }
    media(perPage: 15, sort: POPULARITY_DESC) {
      nodes {
        id type isAdult title { romaji english native }
        coverImage { extraLarge large }
        bannerImage
        streamingEpisodes { title thumbnail }
      }
    }
  }
}`;

interface RawWork {
  id: number;
  type: 'ANIME' | 'MANGA';
  isAdult: boolean | null;
  title: RawTitle;
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
  bannerImage?: string | null;
  streamingEpisodes?: { title?: string | null; thumbnail?: string | null }[] | null;
}

/**
 * Réponse d'AniList → galerie (images vérifiées, œuvres pour adultes exclues). AniList rattache
 * parfois les mêmes épisodes à plusieurs saisons (Re:Zero) : une scène n'apparaît qu'une fois.
 */
export function toGallery(
  raw: { name?: { full?: string | null; alternative?: (string | null)[] | null } | null; image?: { large?: string | null } | null; media?: { nodes?: RawWork[] | null } | null } | null,
): CharacterGallery {
  const image = raw?.image?.large ?? null;
  const names = [raw?.name?.full, ...(raw?.name?.alternative ?? [])]
    .map((n) => (n ?? '').trim())
    .filter((n, i, all) => n.length >= 2 && n.length <= 100 && all.indexOf(n) === i)
    .slice(0, 6);
  const seen = new Set<string>();
  const works = (raw?.media?.nodes ?? [])
    .filter((w) => !w.isAdult)
    .map((w) => {
      const cover = w.coverImage?.extraLarge ?? w.coverImage?.large ?? null;
      const scenes = (w.streamingEpisodes ?? [])
        .filter((e): e is { title: string | null; thumbnail: string } => validBannerUrl(e.thumbnail) && !seen.has(e.thumbnail))
        .slice(0, MAX_SCENES)
        .map((e) => {
          seen.add(e.thumbnail);
          return { title: (e.title ?? '').slice(0, 200), image: e.thumbnail };
        });
      const titles = [w.title.romaji, w.title.english].map((t) => (t ?? '').trim().slice(0, 200)).filter((t, i, all) => t && all.indexOf(t) === i);
      return { id: w.id, type: w.type, title: displayTitle(w.title), titles, cover: validImageUrl(cover) ? cover : null, banner: validImageUrl(w.bannerImage) ? w.bannerImage : null, scenes };
    })
    .filter((w) => w.cover || w.banner || w.scenes.length);
  return { image: validImageUrl(image) ? image : null, names, works };
}

export async function characterGallery(characterId: number): Promise<CharacterGallery> {
  const data = await gql<{ Character: Parameters<typeof toGallery>[0] }>('galerie', GALLERY_QUERY, { id: characterId }, WEEK);
  return toGallery(data.Character);
}
