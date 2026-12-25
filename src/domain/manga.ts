/**
 * Manga ouverts. En règle générale, les personnages d'un manga se choisissent sur l'anime qui
 * l'adapte, et un manga sans anime n'a pas de top. Exceptions demandées par la famille : ces manga
 * ont leur propre top, sur leur page (identifiants AniList) :
 *   - Gantz : l'anime n'en adapte que le début ; le top se fait sur le manga, avec les personnages
 *     des anime qui l'adaptent, et la page de l'anime renvoie au manga ;
 *   - JoJo, partie 8 (JoJolion) et partie 9 (The JOJOLands) : sans anime ; ils prennent leur place
 *     dans « JoJo, partie par partie », après Steel Ball Run.
 * Fonctions pures, testées dans tests/jojo.test.ts.
 */

export interface OpenManga {
  /** Identifiant AniList du manga. */
  id: number;
  name: string;
  /** Partie de JoJo's Bizarre Adventure. */
  jojoPart?: number;
}

export const OPEN_MANGA: readonly OpenManga[] = [
  { id: 30564, name: 'Gantz' },
  { id: 55515, name: 'JoJolion', jojoPart: 8 },
  { id: 138072, name: 'The JOJOLands', jojoPart: 9 },
];

export function openManga(id: number): OpenManga | undefined {
  return OPEN_MANGA.find((m) => m.id === id);
}

export function isOpenManga(id: number): boolean {
  return openManga(id) !== undefined;
}

/** Le manga ouvert parmi les œuvres d'origine d'un anime (l'anime Gantz → le manga Gantz). */
export function openMangaAmong(ids: readonly number[]): OpenManga | undefined {
  return OPEN_MANGA.find((m) => ids.includes(m.id));
}

/** Les parties de JoJo qui n'existent qu'en manga, dans l'ordre. */
export const JOJO_MANGA_PARTS: readonly (OpenManga & { jojoPart: number })[] = OPEN_MANGA.filter((m): m is OpenManga & { jojoPart: number } => m.jojoPart !== undefined).sort((a, b) => a.jojoPart - b.jojoPart);
