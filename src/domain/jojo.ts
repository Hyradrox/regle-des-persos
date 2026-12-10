/**
 * JoJo's Bizarre Adventure : cas spécial. Sur AniList, toutes les parties forment une seule
 * chaîne de suites (2012 → Steel Ball Run). Les réunir mélangerait des héros qui n'ont rien à voir.
 * Ici, chaque PARTIE est un « anime complet » (avec son propre top) ; dans les profils, les parties
 * sont regroupées sous une seule carte JoJo. Fonctions pures, testées dans tests/jojo.test.ts.
 */

export const JOJO_NAME = 'JoJo’s Bizarre Adventure';

/** Parties reconnues dans les titres AniList (anglais ou japonais romanisé). */
const PARTS: { n: number; name: string; re: RegExp }[] = [
  { n: 3, name: 'Stardust Crusaders', re: /stardust/i },
  { n: 4, name: 'Diamond is Unbreakable', re: /diamond|kudakenai/i },
  { n: 5, name: 'Golden Wind', re: /golden wind|ougon no kaze|vento aureo/i },
  { n: 6, name: 'Stone Ocean', re: /stone ocean/i },
  { n: 7, name: 'Steel Ball Run', re: /steel ball run/i },
  { n: 8, name: 'JoJolion', re: /jojolion/i },
  { n: 9, name: 'The JOJOLands', re: /jojolands/i },
];

/** Un titre de JoJo (saison AniList ou top enregistré). */
export function isJojoTitle(title: string): boolean {
  return /jojo|steel ball run/i.test(title);
}

/** Numéro de partie lu dans un titre ; null si aucun mot-clé (la série de 2012 : parties 1 et 2). */
export function jojoPartNumber(title: string): number | null {
  return PARTS.find((p) => p.re.test(title))?.n ?? null;
}

/** « Parties 1 et 2 : Phantom Blood et Battle Tendency », « Partie 3 : Stardust Crusaders »… */
export function jojoPartLabel(n: number): string {
  if (n <= 2) return 'Parties 1 et 2 : Phantom Blood et Battle Tendency';
  const part = PARTS.find((p) => p.n === n);
  return part ? `Partie ${n} : ${part.name}` : `Partie ${n}`;
}

/** Titre complet d'une partie, enregistré avec le top : « JoJo’s Bizarre Adventure – Partie 3 : … ». */
export function jojoPartTitle(n: number): string {
  return `${JOJO_NAME} – ${jojoPartLabel(n)}`;
}

/**
 * Range des saisons (dans l'ordre chronologique) par partie. Une saison sans mot-clé rejoint la
 * partie précédente ; la toute première (série de 2012) forme les parties 1 et 2.
 */
export function groupJojoParts<T extends { title: string }>(seasons: T[]): { n: number; seasons: T[] }[] {
  const parts: { n: number; seasons: T[] }[] = [];
  for (const s of seasons) {
    const last = parts[parts.length - 1];
    const n = jojoPartNumber(s.title) ?? last?.n ?? 1;
    if (last && last.n === n) last.seasons.push(s);
    else parts.push({ n, seasons: [s] });
  }
  return parts;
}

/**
 * Section d'un top JoJo dans un profil. Les tops enregistrés depuis ce découpage portent le titre
 * de leur partie ; un ancien top (titre d'une saison) garde son titre et passe après les parties.
 */
export function jojoSection(title: string): { order: number; label: string } {
  const own = /–\s*(Parties?\s+(\d+).*)$/.exec(title);
  if (own) return { order: Number(own[2]), label: own[1] };
  return { order: 100 + (jojoPartNumber(title) ?? 0), label: title };
}
