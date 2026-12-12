/**
 * Jeux vidéo : données d'IGDB (base de jeux de Twitch), lues par le relais Supabase « jeux »
 * (supabase/functions/jeux : il garde la clé et n'accepte que quelques demandes prévues).
 * Ici : cache (mémoire + navigateur), mise en forme pour l'application. Les identifiants sont ceux
 * de la base : 1 000 000 000 + identifiant IGDB (src/domain/universe.ts).
 */
import type { JeuxRequest } from '../../supabase/functions/jeux';
import { DEFAULT_CHARACTER, DEFAULT_COVER } from '../anilist/map';
import type { MediaCardInfo } from '../anilist/client';
import { isAllowedImage } from '../domain/rules';
import { fromIgdb } from '../domain/universe';
import type { CharacterNode, MediaRef } from '../types';

/** Appel du relais (fourni par le Backend : mode connecté ou démo). */
export type JeuxCaller = (request: JeuxRequest) => Promise<unknown>;

const PREFIX = 'regle-des-persos:jeux:v1:';
const DAY = 24 * 3600_000;
const PAGE_SIZE = 50;

// ---------- cache ----------

const memory = new Map<string, { t: number; v: unknown }>();

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

async function cached<T>(call: JeuxCaller, request: JeuxRequest, ttl: number): Promise<T> {
  const key = JSON.stringify(request);
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && now - hit.t < ttl) return hit.v as T;
  try {
    const raw = store()?.getItem(PREFIX + key);
    if (raw) {
      const entry = JSON.parse(raw) as { t: number; v: T };
      if (now - entry.t < ttl) {
        memory.set(key, entry);
        return entry.v;
      }
    }
  } catch {
    /* cache illisible : on redemande */
  }
  const v = (await call(request)) as T;
  const entry = { t: now, v };
  memory.set(key, entry);
  try {
    store()?.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    /* stockage plein : le cache mémoire suffit */
  }
  return v;
}

export function clearJeuxCache(): void {
  memory.clear();
}

// ---------- données IGDB ----------

interface RawGame {
  id: number;
  name: string;
  cover?: { image_id?: string };
  first_release_date?: number;
  genres?: { name: string }[];
  total_rating?: number;
  summary?: string;
  artworks?: { image_id?: string }[];
  screenshots?: { image_id?: string }[];
  platforms?: { name: string }[];
  involved_companies?: { company?: { name?: string }; developer?: boolean }[];
  franchises?: { name: string }[];
}

interface RawCharacter {
  id: number;
  name: string;
  mug_shot?: { image_id?: string };
  games?: number[];
}

/** Image IGDB (taille : cover_big 264×374, 1080p…). */
export function igdbImage(hash: string | undefined, size: 'cover_big' | 'cover_small' | '1080p' | 'screenshot_big'): string | null {
  if (!hash || !/^[a-z0-9]+$/i.test(hash)) return null;
  const url = `https://images.igdb.com/igdb/image/upload/t_${size}/${hash}.jpg`;
  return isAllowedImage(url) ? url : null;
}

/** Genres d'IGDB en français. */
const GENRES_FR: Record<string, string> = {
  'Point-and-click': 'Point & click',
  Fighting: 'Combat',
  Shooter: 'Tir',
  Music: 'Musique',
  Platform: 'Plateforme',
  Puzzle: 'Réflexion',
  Racing: 'Course',
  'Real Time Strategy (RTS)': 'Stratégie en temps réel',
  'Role-playing (RPG)': 'Jeu de rôle',
  Simulator: 'Simulation',
  Sport: 'Sport',
  Strategy: 'Stratégie',
  'Turn-based strategy (TBS)': 'Stratégie au tour par tour',
  Tactical: 'Tactique',
  "Hack and slash/Beat 'em up": 'Beat them all',
  'Quiz/Trivia': 'Quiz',
  Pinball: 'Flipper',
  Adventure: 'Aventure',
  Indie: 'Indépendant',
  Arcade: 'Arcade',
  'Visual Novel': 'Visual novel',
  'Card & Board Game': 'Cartes et plateau',
  MOBA: 'MOBA',
};
export const gameGenreLabel = (g: string): string => GENRES_FR[g] ?? g;

export interface GameDetail extends MediaCardInfo {
  igdbId: number;
  summary: string | null;
  banner: string | null;
  platforms: string[];
  developers: string[];
  franchises: string[];
}

export function toGameCard(g: RawGame): MediaCardInfo {
  return {
    id: fromIgdb(g.id),
    type: 'JEU',
    title: (g.name || 'Sans titre').slice(0, 300),
    image: igdbImage(g.cover?.image_id, 'cover_big') ?? DEFAULT_COVER,
    format: null,
    year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
    genres: (g.genres ?? []).map((x) => gameGenreLabel(x.name)),
    score: typeof g.total_rating === 'number' ? Math.round(g.total_rating) : null,
  };
}

export function toGameDetail(g: RawGame): GameDetail {
  const art = g.artworks?.[0]?.image_id ?? g.screenshots?.[0]?.image_id;
  return {
    ...toGameCard(g),
    igdbId: g.id,
    summary: g.summary?.trim() || null,
    banner: igdbImage(art, '1080p'),
    platforms: (g.platforms ?? []).map((p) => p.name).slice(0, 12),
    developers: [...new Set((g.involved_companies ?? []).filter((c) => c.developer && c.company?.name).map((c) => c.company?.name as string))],
    franchises: (g.franchises ?? []).map((f) => f.name),
  };
}

/** Personnage IGDB → personnage de l'application (ceux avec un portrait d'abord). */
export function toGameCharacter(c: RawCharacter): CharacterNode {
  return { id: fromIgdb(c.id), name: (c.name || 'Sans nom').slice(0, 200), nativeName: null, image: igdbImage(c.mug_shot?.image_id, 'cover_big') ?? DEFAULT_CHARACTER, role: null };
}

/** Les jeux les plus populaires (ou les mieux notés), 50 par page. */
export async function popularGames(call: JeuxCaller, page: number, tri: 'populaires' | 'notes' = 'populaires'): Promise<{ items: MediaCardInfo[]; hasNext: boolean }> {
  const raw = await cached<RawGame[]>(call, { op: 'populaires', page, tri }, DAY);
  return { items: raw.map(toGameCard), hasNext: raw.length === PAGE_SIZE };
}

export async function searchGames(call: JeuxCaller, q: string): Promise<MediaCardInfo[]> {
  const raw = await cached<RawGame[]>(call, { op: 'recherche', q }, DAY);
  return raw.map(toGameCard);
}

export async function getGame(call: JeuxCaller, igdbId: number): Promise<GameDetail | null> {
  const raw = await cached<RawGame[]>(call, { op: 'jeu', id: igdbId }, 7 * DAY);
  return raw[0] ? toGameDetail(raw[0]) : null;
}

/** Personnages d'un jeu, 50 par page (ceux qui ont un portrait d'abord). */
export async function gameCharacters(call: JeuxCaller, igdbId: number, page: number): Promise<{ items: CharacterNode[]; hasNext: boolean }> {
  const raw = await cached<RawCharacter[]>(call, { op: 'persos', jeu: igdbId, page }, 7 * DAY);
  const items = raw.map(toGameCharacter).sort((a, b) => Number(a.image === DEFAULT_CHARACTER) - Number(b.image === DEFAULT_CHARACTER));
  return { items, hasNext: raw.length === PAGE_SIZE };
}

/** Parmi ces jeux (identifiants IGDB), ceux qui ont des personnages (pour le défilé). */
export async function gamesWithCharacters(call: JeuxCaller, igdbIds: number[]): Promise<Set<number>> {
  if (!igdbIds.length) return new Set();
  const raw = await cached<RawCharacter[]>(call, { op: 'avec_persos', ids: igdbIds }, 7 * DAY);
  const wanted = new Set(igdbIds);
  return new Set(raw.flatMap((c) => c.games ?? []).filter((id) => wanted.has(id)));
}

/** Référence d'un jeu pour la base (top, liste, Top 10). */
export function gameRef(g: Pick<MediaCardInfo, 'id' | 'title' | 'image'>): MediaRef {
  return { id: g.id, type: 'JEU', title: g.title, image: g.image };
}
