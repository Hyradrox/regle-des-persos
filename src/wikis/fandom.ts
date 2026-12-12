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
import { cachedGet, WEEK, WikidataError } from './http';

/** Wikis qui parlent de tous les jeux, ou d'autre chose qu'un univers : écartés. */
const GENERIC = new Set(
  'gamicus video-game-databank video-games videogames nintendo nintendo-switch playstation xbox steam gaming youtube zelda-archive pcgamingwiki vgmusic soundtrack awards listofdeaths nintendo3ds wii psvita community tropedia manga anime animanga villains heroes vsbattles powerlisting deathbattle characterprofile fictionalcharacters'.split(' '),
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
  // Avec des tirets aussi : beaucoup de wikis d'anime s'écrivent ainsi (kimetsu-no-yaiba, spy-x-family).
  const hyphen = (t: string) => t.split(/\s+/).map(compact).filter(Boolean).join('-');
  return [...new Set([compact(base), hyphen(base), compact(noNumber), compact(first)])].filter((w) => w.length >= 3 && WIKI.test(w) && !GENERIC.has(w));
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

/** Wikis qui n'existent pas (ou injoignables) : pas de nouvel essai pendant un jour. */
function isDead(wiki: string): boolean {
  return readChoice(`mort:${wiki}`) === wiki;
}

function markDead(wiki: string): void {
  saveChoice(`mort:${wiki}`, wiki, DAY);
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
  for (const c of list.filter((x) => !isDead(x.wiki)).slice(0, 4)) {
    let images: Map<string, string>;
    try {
      images = await wikiImages(c.wiki, names);
    } catch (e) {
      // Wiki inexistant : plus d'essai pendant un jour. Lenteur ou coupure : candidat suivant.
      if (e instanceof WikidataError && e.missing) markDead(c.wiki);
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

// ---------- toutes les images d'un personnage (avatar, fond, bannière) ----------

/**
 * Noms à essayer pour un personnage d'anime : tel quel, sans voyelles longues (« Satoru Gojou » →
 * « Satoru Gojo », « Yuuji » → « Yuji »), dans l'ordre japonais (« Natsuki Subaru »), puis ses
 * autres noms.
 */
export function nameVariants(name: string, others: string[] = []): string[] {
  const short = (n: string) => n.replace(/ou/g, 'o').replace(/uu/g, 'u');
  const swap = (n: string) => {
    const w = n.trim().split(/\s+/);
    return w.length === 2 ? `${w[1]} ${w[0]}` : n;
  };
  const base = [name, short(name)];
  return [...new Set([...base, ...base.map(swap), ...others.slice(0, 3)].map((n) => n.trim()).filter((n) => n.length >= 2 && n.length <= 200 && !/[#<>[\]{}|]/.test(n)))].slice(0, 10);
}


/** Page d'un personnage dans un wiki : le premier de ses noms qui y a une page (pas une homonymie ni une liste). */
async function resolvePage(wiki: string, names: string[]): Promise<string | null> {
  if (isDead(wiki)) return null;
  let d: PagesAnswer;
  try {
    d = await cachedGet<PagesAnswer>(`https://${wiki}.fandom.com/api.php`, { action: 'query', prop: 'pageprops', ppprop: 'disambiguation', redirects: '1', titles: names.join('|') });
  } catch (e) {
    if (e instanceof WikidataError && e.missing) markDead(wiki);
    return null;
  }
  const normalized = new Map((d.query?.normalized ?? []).map((n) => [n.from, n.to]));
  const redirects = new Map((d.query?.redirects ?? []).map((n) => [n.from, n.to]));
  const ok = new Set(
    Object.values(d.query?.pages ?? {})
      .filter((p) => !('missing' in p) && !p.pageprops && !/^(list|lists|category|liste)\b/i.test(p.title) && !/\b(characters|personnages)$/i.test(p.title))
      .map((p) => p.title),
  );
  for (const n of names) {
    const t = normalized.get(n) ?? n;
    const page = redirects.get(t) ?? t;
    if (ok.has(page)) return page;
  }
  return null;
}

export interface FandomImage {
  /** Image de 600 px de large (ou l'originale, plus petite). */
  url: string;
  /** Pour une bannière : jusqu'à 1 200 px de large. */
  large: string;
  /** Image large (scène, paysage) : plutôt pour une bannière. */
  wide: boolean;
}

interface ImagesAnswer {
  query?: { pages?: Record<string, { title: string; imageinfo?: { url?: string; thumburl?: string; width?: number; height?: number; mime?: string }[] }> };
}

/** Fichiers à écarter : icônes, logos, drapeaux, signatures… */
const NOT_A_PICTURE = /icon|logo|flag|symbol|signature|emblem|sprite|button|kanji|\.svg|\.gif/i;

/** Toutes les images de la page d'un personnage et de sa galerie (« /Gallery »), assez grandes. */
export async function pageImages(wiki: string, page: string): Promise<FandomImage[]> {
  const d = await cachedGet<ImagesAnswer>(`https://${wiki}.fandom.com/api.php`, {
    action: 'query',
    generator: 'images',
    titles: [page, `${page}/Gallery`, `${page}/Image Gallery`].join('|'),
    gimlimit: '100',
    prop: 'imageinfo',
    iiprop: 'url|size|mime',
    iiurlwidth: '600',
  });
  const out: FandomImage[] = [];
  const files = Object.values(d.query?.pages ?? {}).sort((a, b) => a.title.localeCompare(b.title));
  for (const f of files) {
    const info = f.imageinfo?.[0];
    if (!info || NOT_A_PICTURE.test(f.title) || !/^image\/(png|jpeg|webp)$/.test(info.mime ?? '')) continue;
    const w = info.width ?? 0;
    const h = info.height ?? 0;
    if (w < 250 || h < 250) continue;
    const url = w > 600 ? info.thumburl : info.url;
    const large = w > 1200 ? info.thumburl?.replace('/scale-to-width-down/600', '/scale-to-width-down/1200') : info.url;
    if (!isAllowedImage(url) || !isAllowedImage(large)) continue;
    out.push({ url, large, wide: w >= 1.4 * h });
  }
  return out.slice(0, 60);
}

export interface FandomGallery {
  wiki: string;
  page: string;
  images: FandomImage[];
}

/**
 * Images d'un personnage dans le wiki de son œuvre (`workKey` : même clé que pour les portraits,
 * pour garder le même wiki). Le wiki est le premier candidat qui a une page à l'un de ses noms.
 */
export async function fandomGallery(workKey: string, list: WikiCandidate[], names: string[]): Promise<FandomGallery | null> {
  const known = readChoice(workKey);
  const tries = known ? [known] : list.map((c) => c.wiki).slice(0, 5);
  for (const wiki of tries) {
    const page = await resolvePage(wiki, names);
    if (!page) continue;
    if (!known) saveChoice(workKey, wiki);
    const images = await pageImages(wiki, page).catch(() => []);
    return images.length ? { wiki, page, images } : null;
  }
  return null;
}
