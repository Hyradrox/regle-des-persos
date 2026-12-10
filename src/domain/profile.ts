/**
 * Personnalisation du profil : cadrage de l'avatar, bannière, images du menu. Les mêmes limites
 * sont vérifiées par la base (supabase/schema.sql) et par le mode démo. Fonctions pures, testées
 * dans tests/profile.test.ts.
 */
import { IMAGE_PREFIX } from './rules';

/** Point visé dans l'image (en %) et zoom (en %, 100 = image entière). */
export interface AvatarFrame {
  x: number;
  y: number;
  zoom: number;
}

export interface Banner {
  url: string;
  /** Position verticale (en %) : 0 = haut de l'image, 100 = bas. */
  y: number;
}

/** Sections du menu qu'on peut décorer avec un personnage. */
export const MENU_SECTIONS = [
  { key: 'accueil', label: 'Accueil' },
  { key: 'defile', label: 'Défilé' },
  { key: 'tournoi', label: 'Tournoi' },
  { key: 'explorer', label: 'Explorer' },
  { key: 'tops', label: 'Mes tops' },
  { key: 'liste', label: 'Ma liste' },
  { key: 'duels', label: 'Duels' },
  { key: 'famille', label: 'Famille' },
  { key: 'menu', label: 'Menu (téléphone)' },
] as const;
export type MenuSection = (typeof MENU_SECTIONS)[number]['key'];
export type MenuImages = Partial<Record<MenuSection, string>>;

/** Visage en haut de l'image, sans zoom : le cadrage des images de personnages d'AniList. */
export const DEFAULT_FRAME: AvatarFrame = { x: 50, y: 0, zoom: 100 };
export const ZOOM_MAX = 300;
export const DEFAULT_BANNER_Y = 30;

/** Présence du personnage en fond : 0 discret, 1 normal, 2 marqué. */
export type ThemeLevel = 0 | 1 | 2;
export const THEME_LEVELS: { value: ThemeLevel; label: string }[] = [
  { value: 0, label: 'Discret' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Marqué' },
];

/** Image large (bannière d'AniList) : affichée en haut de la page plutôt qu'à droite. */
export function isWideImage(url: string): boolean {
  return url.includes('/banner/');
}

export function validImageUrl(u: unknown): u is string {
  return typeof u === 'string' && u.startsWith(IMAGE_PREFIX) && u.length <= 500 && !/[\s"'<>]/.test(u);
}

/** Scènes d'épisodes (miniatures fournies à AniList, hébergées par Crunchyroll) : bannière seulement. */
export const SCENE_PREFIX = 'https://img1.ak.crunchyroll.com/';

/** Bannière : une image AniList, ou une scène d'épisode. */
export function validBannerUrl(u: unknown): u is string {
  return validImageUrl(u) || (typeof u === 'string' && u.startsWith(SCENE_PREFIX) && u.length <= 500 && !/[\s"'<>]/.test(u));
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(v) ? v : min)));

/** Valeurs entières dans les limites acceptées par la base. */
export function clampFrame(f: AvatarFrame): AvatarFrame {
  return { x: clamp(f.x, 0, 100), y: clamp(f.y, 0, 100), zoom: clamp(f.zoom, 100, ZOOM_MAX) };
}

export function validFrame(f: AvatarFrame): boolean {
  const c = clampFrame(f);
  return c.x === f.x && c.y === f.y && c.zoom === f.zoom;
}

export function validMenuImages(m: MenuImages): boolean {
  const keys = new Set<string>(MENU_SECTIONS.map((s) => s.key));
  return Object.entries(m).every(([k, v]) => keys.has(k) && validImageUrl(v));
}

/** Style d'une image cadrée (avatar) : le point visé reste au centre du zoom. */
export function frameStyle(f: AvatarFrame): { objectPosition: string; transform?: string; transformOrigin?: string } {
  const at = `${f.x}% ${f.y}%`;
  return f.zoom === 100 ? { objectPosition: at } : { objectPosition: at, transform: `scale(${f.zoom / 100})`, transformOrigin: at };
}

/**
 * Glisser l'aperçu de `dx`, `dy` pixels (cadre de `size` pixels) : l'image suit le doigt, donc le
 * point visé part dans l'autre sens ; plus le zoom est fort, plus le déplacement est fin.
 */
export function dragFrame(start: AvatarFrame, dx: number, dy: number, size: number): AvatarFrame {
  const k = 100 / size / (start.zoom / 100);
  return clampFrame({ ...start, x: start.x - dx * k, y: start.y - dy * k });
}

/** Remplit le menu avec ses personnages, dans l'ordre donné (Top 10 d'abord), sans doublon. */
export function autoMenu(images: string[]): MenuImages {
  const unique = [...new Set(images.filter(validImageUrl))];
  const out: MenuImages = {};
  MENU_SECTIONS.forEach((s, i) => {
    if (unique.length) out[s.key] = unique[i % unique.length];
  });
  return out;
}

/** Lecture prudente des colonnes de la base (absentes d'une ancienne base : valeurs par défaut). */
export function readProfileExtras(r: Record<string, unknown>): { avatarFrame: AvatarFrame; banner: Banner | null; menuImages: MenuImages; theme: string | null; themeBackground: string | null; themeLevel: ThemeLevel } {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const avatarFrame = clampFrame({ x: num(r.avatar_x, DEFAULT_FRAME.x), y: num(r.avatar_y, DEFAULT_FRAME.y), zoom: num(r.avatar_zoom, DEFAULT_FRAME.zoom) });
  const banner = validBannerUrl(r.banner_url) ? { url: r.banner_url, y: clamp(num(r.banner_y, DEFAULT_BANNER_Y), 0, 100) } : null;
  const theme = validImageUrl(r.theme_url) ? r.theme_url : null;
  const themeBackground = validImageUrl(r.theme_bg_url) ? r.theme_bg_url : null;
  const themeLevel = (r.theme_level === 0 || r.theme_level === 2 ? r.theme_level : 1) as ThemeLevel;
  const menuImages: MenuImages = {};
  if (r.menu_images && typeof r.menu_images === 'object' && !Array.isArray(r.menu_images)) {
    for (const s of MENU_SECTIONS) {
      const v = (r.menu_images as Record<string, unknown>)[s.key];
      if (validImageUrl(v)) menuImages[s.key] = v;
    }
  }
  return { avatarFrame, banner, menuImages, theme, themeBackground, themeLevel };
}
