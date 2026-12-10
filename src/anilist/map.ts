/** Conversion des réponses d'AniList vers les types de l'application. Fonctions pures (tests/anilist.test.ts). */
import { IMAGE_PREFIX } from '../domain/rules';
import type { CharacterNode, MediaDetail, MediaRef, MediaType } from '../types';

export const DEFAULT_COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/default.jpg';
export const DEFAULT_CHARACTER = 'https://s4.anilist.co/file/anilistcdn/character/large/default.jpg';

export interface RawTitle {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
}

export interface RawMedia {
  id: number;
  type: MediaType;
  title: RawTitle;
  coverImage?: { large?: string | null; medium?: string | null } | null;
  bannerImage?: string | null;
  format?: string | null;
  startDate?: { year?: number | null } | null;
  genres?: string[] | null;
  averageScore?: number | null;
  description?: string | null;
  episodes?: number | null;
  chapters?: number | null;
  status?: string | null;
}

export interface RawCharacterEdge {
  role?: 'MAIN' | 'SUPPORTING' | 'BACKGROUND' | null;
  node: { id: number; name: { full?: string | null; native?: string | null }; image?: { large?: string | null; medium?: string | null } | null; favourites?: number | null };
}

/** Image AniList seulement (les autres adresses sont refusées, ici comme dans la base). */
export function safeImage(url: string | null | undefined, fallback: string): string {
  return typeof url === 'string' && url.startsWith(IMAGE_PREFIX) && url.length <= 500 && !/[\s"'<>]/.test(url) ? url : fallback;
}

/** Titre affiché : anglais s'il existe, sinon romaji, sinon japonais. */
export function displayTitle(t: RawTitle): string {
  return (t.english || t.romaji || t.native || 'Sans titre').trim().slice(0, 300);
}

export function toMediaRef(m: RawMedia): MediaRef {
  return { id: m.id, type: m.type, title: displayTitle(m.title), image: safeImage(m.coverImage?.large ?? m.coverImage?.medium, DEFAULT_COVER) };
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#039;': "'", '&#39;': "'", '&nbsp;': ' ', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…' };

/** Résumé AniList (HTML simple) → texte brut, affiché sans jamais interpréter de HTML. */
export function plainText(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&[#\w]+;/g, (e) => ENTITIES[e] ?? e)
    .replace(/~!|!~/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function toMediaDetail(m: RawMedia): MediaDetail {
  const ref = toMediaRef(m);
  return {
    ...ref,
    titleRomaji: (m.title.romaji ?? ref.title).trim(),
    titleNative: m.title.native?.trim() || null,
    banner: m.bannerImage ? safeImage(m.bannerImage, '') || null : null,
    genres: (m.genres ?? []).filter((g) => g !== 'Hentai'),
    description: plainText(m.description),
    format: m.format ?? null,
    year: m.startDate?.year ?? null,
    episodes: m.episodes ?? null,
    chapters: m.chapters ?? null,
    score: m.averageScore ?? null,
    status: m.status ?? null,
  };
}

export function toCharacter(e: RawCharacterEdge): CharacterNode {
  const name = (e.node.name.full || e.node.name.native || `Personnage ${e.node.id}`).trim().slice(0, 200);
  return {
    id: e.node.id,
    name,
    nativeName: e.node.name.native?.trim() || null,
    image: safeImage(e.node.image?.large ?? e.node.image?.medium, DEFAULT_CHARACTER),
    role: e.role ?? null,
    ...(typeof e.node.favourites === 'number' ? { favourites: e.node.favourites } : {}),
  };
}

const FORMATS: Record<string, string> = {
  TV: 'Série TV',
  TV_SHORT: 'Série courte',
  MOVIE: 'Film',
  SPECIAL: 'Spécial',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'Clip',
  MANGA: 'Manga',
  NOVEL: 'Light novel',
  ONE_SHOT: 'One shot',
};

export function formatLabel(f: string | null): string {
  return f ? (FORMATS[f] ?? f) : '';
}

const STATUSES: Record<string, string> = {
  FINISHED: 'Terminé',
  RELEASING: 'En cours de diffusion',
  NOT_YET_RELEASED: 'À venir',
  CANCELLED: 'Annulé',
  HIATUS: 'En pause',
};

export function mediaStatusLabel(s: string | null): string {
  return s ? (STATUSES[s] ?? s) : '';
}
