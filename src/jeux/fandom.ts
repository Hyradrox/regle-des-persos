/**
 * Portraits des wikis de fans (Fandom) : bien plus d'images de personnages que Wikipédia, y
 * compris pour les personnages secondaires. Chaque wiki a l'API MediaWiki
 * (https://<wiki>.fandom.com/api.php, ouverte aux navigateurs avec origin=*) ; les images sont
 * sur static.wikia.nocookie.net. Seuls les wikis anglais, consacrés à un univers (pas les wikis
 * de tous les jeux).
 *
 * Le wiki d'un jeu vient de Wikidata (« Fandom article ID », P6262, du jeu ou de sa série), sinon
 * de son titre (« The Witcher » → witcher.fandom.com). Il n'est retenu que s'il connaît vraiment
 * les personnages du jeu ; le choix (ou l'absence de wiki) est gardé une semaine.
 */
import { isAllowedImage } from '../domain/rules';
import { cachedGet, WEEK } from './http';

/** Wikis qui parlent de tous les jeux, ou d'autre chose qu'un univers : écartés. */
const GENERIC = new Set(
  'gamicus video-game-databank video-games videogames nintendo nintendo-switch playstation xbox steam gaming youtube zelda-archive pcgamingwiki vgmusic soundtrack awards listofdeaths nintendo3ds wii psvita community'.split(' '),
);
/** Sous-domaine d'un wiki anglais (les autres langues ont un point : « fr.witcher »). */
const WIKI = /^[a-z0-9][a-z0-9-]{1,60}$/;

export interface WikiCandidate {
  wiki: string;
  /** Indiqué par Wikidata pour ce jeu ou sa série (sinon : deviné d'après un titre). */
  sure: boolean;
}

/** Wiki d'un identifiant Fandom de Wikidata (« witcher:Geralt_of_Rivia » → witcher), ou null. */
export function wikiOf(fandomId: string): string | null {
  const w = fandomId.split(':')[0].trim().toLowerCase();
  return WIKI.test(w) && !GENERIC.has(w) ? w : null;
}

const compact = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Wikis probables d'après un titre : « The Witcher 3: Wild Hunt » → witcher3, witcher. */
export function wikiGuesses(title: string): string[] {
  const base = title
    .split(/[:–—]\s|\s-\s/)[0]
    .replace(/^the\s+/i, '')
    .trim();
  const noNumber = base.replace(/\s+(\d+|[ivx]+)$/i, '');
  const first = base.split(/\s+/)[0] ?? '';
  return [...new Set([compact(base), compact(noNumber), compact(first)])].filter((w) => w.length >= 3 && WIKI.test(w) && !GENERIC.has(w));
}

/** Liste de candidats sans doublon : ceux de Wikidata d'abord, puis les devinés. */
export function candidates(fandomIds: string[], titles: string[]): WikiCandidate[] {
  const out = new Map<string, WikiCandidate>();
  for (const id of fandomIds) {
    const w = wikiOf(id);
    if (w && !out.has(w)) out.set(w, { wiki: w, sure: true });
  }
  for (const w of titles.flatMap(wikiGuesses)) if (!out.has(w)) out.set(w, { wiki: w, sure: false });
  return [...out.values()];
}

interface PagesAnswer {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: Record<string, { title: string; thumbnail?: { source?: string }; pageprops?: Record<string, unknown> }>;
  };
}

const STOP = new Set(['the', 'of', 'a', 'an', 'and', 'le', 'la', 'les', 'de', 'des', 'du']);
const words = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));

/**
 * La page trouvée parle bien de ce personnage : tous les mots du plus court des deux noms sont
 * dans l'autre (« Blaidd » ↔ « Blaidd the Half-Wolf », « The Knight » ↔ « Knight »), et ce n'est
 * pas une liste (« Protagonist » → « List of Protagonists »).
 */
export function samePage(name: string, title: string): boolean {
  if (/^(list|lists|category|liste)\b/i.test(title)) return false;
  const [a, b] = [words(name), words(title)];
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
  return short.every((w) => long.has(w));
}

/** Image de la page de chaque nom dans un wiki (redirections suivies ; pages d'homonymie et listes écartées). */
export async function wikiImages(wiki: string, names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  // 50 titres par appel ; les caractères interdits dans un titre de page sont écartés.
  const unique = [...new Set(names.map((n) => n.trim()).filter((n) => n && n.length <= 200 && !/[#<>[\]{}|]/.test(n)))].slice(0, 50);
  if (!unique.length) return out;
  const d = await cachedGet<PagesAnswer>(`https://${wiki}.fandom.com/api.php`, {
    action: 'query',
    prop: 'pageimages|pageprops',
    ppprop: 'disambiguation',
    piprop: 'thumbnail',
    pithumbsize: '400',
    redirects: '1',
    titles: unique.join('|'),
  });
  const normalized = new Map((d.query?.normalized ?? []).map((n) => [n.from, n.to]));
  const redirects = new Map((d.query?.redirects ?? []).map((n) => [n.from, n.to]));
  const byTitle = new Map<string, string>();
  for (const p of Object.values(d.query?.pages ?? {})) {
    const src = p.thumbnail?.source;
    if (!p.pageprops && src && isAllowedImage(src)) byTitle.set(p.title, src);
  }
  for (const n of unique) {
    const t = normalized.get(n) ?? n;
    const page = redirects.get(t) ?? t;
    const image = byTitle.get(page);
    if (image && samePage(n, page)) out.set(n, image);
  }
  return out;
}

const CHOICE = 'regle-des-persos:fandom:v1:';
const DAY = 24 * 3600_000;
/** Choix gardé : `until` = date limite. */
const choices = new Map<string, { until: number; wiki: string | null }>();

function readChoice(key: string): string | null | undefined {
  const now = Date.now();
  const hit = choices.get(key);
  if (hit && now < hit.until) return hit.wiki;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(CHOICE + key);
    if (raw) {
      const entry = JSON.parse(raw) as { until: number; wiki: string | null };
      if (now < entry.until) {
        choices.set(key, entry);
        return entry.wiki;
      }
    }
  } catch {
    /* stockage illisible */
  }
  return undefined;
}

function saveChoice(key: string, wiki: string | null, ttl = WEEK): void {
  const entry = { until: Date.now() + ttl, wiki };
  choices.set(key, entry);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CHOICE + key, JSON.stringify(entry));
  } catch {
    /* stockage plein : la mémoire suffit */
  }
}

/** Pour les tests. */
export function clearFandomChoices(): void {
  choices.clear();
}

/**
 * Images des personnages (`names`) d'un jeu dans son wiki de fans. Le wiki est le premier
 * candidat qui connaît ces personnages : au moins un pour un wiki indiqué par Wikidata ; au moins
 * deux, et le quart des noms, pour un wiki deviné. Au plus 4 essais.
 */
export async function fandomImages(gameKey: string, list: WikiCandidate[], names: string[]): Promise<Map<string, string>> {
  const known = readChoice(gameKey);
  if (known === null) return new Map();
  if (known) return wikiImages(known, names).catch(() => new Map<string, string>());
  let failed = false;
  for (const c of list.slice(0, 4)) {
    let images: Map<string, string>;
    try {
      images = await wikiImages(c.wiki, names);
    } catch {
      // Wiki inexistant (ou réseau) : candidat suivant.
      failed = true;
      continue;
    }
    const enough = c.sure ? images.size >= 1 : images.size >= Math.max(2, Math.ceil(names.length / 4));
    if (enough) {
      saveChoice(gameKey, c.wiki);
      return images;
    }
  }
  // Aucun wiki : gardé une semaine ; un jour seulement si un appel a échoué (wiki inexistant,
  // ou réseau coupé : on réessaiera demain).
  saveChoice(gameKey, null, failed ? DAY : WEEK);
  return new Map();
}
