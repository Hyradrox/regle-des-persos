/**
 * Images d'un personnage dans le wiki de fans de son œuvre (Fandom), en plus de celles de sa source,
 * pour l'avatar, le fond et la bannière du profil. Le wiki vient de Wikidata (fiche de l'œuvre
 * retrouvée par son identifiant AniList ou IGDB), sinon il est deviné d'après ses titres.
 */
import { fandomLinks, wikidataForAniList, wikidataForIgdb } from '../jeux/wikidata';
import { isWikidataId, parseGameKey, WIKIDATA_BASE } from '../domain/universe';
import { candidates, chosenWiki, fandomGallery, nameVariants, type FandomGallery, type WikiCandidate } from './fandom';
import { cachedGet } from './http';

/** Une œuvre où le personnage apparaît. */
export type FanWork = { kind: 'ANIME' | 'MANGA'; id: number; titles: string[] } | { kind: 'jeu'; key: string; titles: string[] };

/** Fiche Wikidata de l'œuvre, et clé du wiki déjà retenu pour ses portraits (jeux). */
async function workItem(w: FanWork): Promise<{ q: number | null; key: string | null }> {
  if (w.kind !== 'jeu') return { q: await wikidataForAniList(w.kind, w.id), key: null };
  const parsed = parseGameKey(w.key);
  if (!parsed) return { q: null, key: null };
  if (parsed.source === 'wikidata') return { q: parsed.q, key: `wd:${parsed.q}` };
  return { q: await wikidataForIgdb(parsed.id, w.titles[0] ?? ''), key: `igdb:${parsed.id}` };
}

/**
 * Galerie du personnage `characterId` (noms : le nom complet d'abord, puis les autres) dans le wiki
 * de ses œuvres (les 3 premières : les plus connues). Jamais d'erreur : au pire, rien.
 */
export async function characterFanGallery(characterId: number, names: string[], works: FanWork[]): Promise<FandomGallery | null> {
  const [full, ...others] = names;
  if (!full) return null;
  const first = works.slice(0, 3);
  try {
    const items = await Promise.all(first.map((w) => workItem(w).catch(() => ({ q: null, key: null }))));
    const links = await Promise.all(items.map((it) => (it.q ? fandomLinks(it.q).catch(() => ({ ids: [], titles: [] })) : { ids: [], titles: [] })));
    // Wiki des portraits du jeu (déjà vérifié), puis ceux de Wikidata, puis les devinés.
    const known: WikiCandidate[] = items.map((it) => (it.key ? chosenWiki(it.key) : null)).filter((w): w is string => Boolean(w)).map((wiki) => ({ wiki, sure: true }));
    const titles = [...first.flatMap((w) => w.titles), ...links.flatMap((l) => l.titles)];
    const list = [...known, ...candidates(links.flatMap((l) => l.ids), titles)].filter((c, i, all) => all.findIndex((x) => x.wiki === c.wiki) === i);
    return await fandomGallery(`perso:${characterId}`, list, nameVariants(full, others), titles);
  } catch {
    return null;
  }
}

/**
 * Noms d'un personnage de jeu vidéo pour les wikis de fans (en anglais) : la fiche Wikidata donne
 * son nom anglais et ses autres noms (« Princesse Zelda » → « Princess Zelda », « Zelda »).
 * Personnage d'IGDB : son nom (déjà en anglais).
 */
export async function gameCharacterNames(characterId: number, name: string): Promise<string[]> {
  if (!isWikidataId(characterId)) return [name];
  const id = `Q${characterId - WIKIDATA_BASE}`;
  try {
    const d = await cachedGet<{ entities?: Record<string, { labels?: Record<string, { value: string }>; aliases?: Record<string, { value: string }[]> }> }>('https://www.wikidata.org/w/api.php', {
      action: 'wbgetentities',
      ids: id,
      props: 'labels|aliases',
      languages: 'en|mul',
    });
    const e = d.entities?.[id];
    const en = e?.labels?.en?.value ?? e?.labels?.mul?.value;
    const aliases = (e?.aliases?.en ?? []).map((a) => a.value);
    return [...new Set([en, ...aliases, name].filter((n): n is string => Boolean(n)))].slice(0, 6);
  } catch {
    return [name];
  }
}
