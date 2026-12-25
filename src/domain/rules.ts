/**
 * Règles du jeu partagées par l'interface et le mode démo. Les mêmes règles sont appliquées par la
 * base (supabase/schema.sql) : c'est elle qui fait foi en ligne. Fonctions pures (tests/domain.test.ts).
 */
import type { Claim, Duel, DuelStatus, LibraryStatus, MediaType, RankingKey, TopSize } from '../types';
import { GENRE_IDS, genreLabel } from './genres';

export const TOP_SIZES: readonly TopSize[] = [1, 2, 3, 4, 5];
/** Plus grand top d'un anime ou d'un jeu (5 personnages). */
export const MAX_TOP_SIZE = 5;
export const RANKING_SIZE = 10;
/**
 * Version attendue de supabase/schema.sql (`public.schema_version()`) : 2 = sujets jeux vidéo et
 * Pokémon, images de Wikipédia ; 3 = administrateur, réglages de la famille ; 6 = équipe Pokémon de
 * 6 sans places spéciales, jeux Pokémon retirés, comptes et suppressions par l'administrateur ;
 * 7 = tops de 1 à 5 personnages (avant : 1, 3 ou 5).
 * À augmenter avec celle du script.
 */
export const SCHEMA_VERSION = 7;
/** Longueur minimale d'un mot de passe (profil, comptes créés par l'administrateur). */
export const MIN_PASSWORD = 10;
/** Images acceptées : AniList, IGDB, Wikipédia, PokéAPI (aussi vérifié par la base : `valid_image`). */
export const IMAGE_PREFIXES: readonly string[] = [
  'https://s4.anilist.co/',
  'https://images.igdb.com/igdb/image/upload/',
  'https://upload.wikimedia.org/wikipedia/',
  'https://thumb.wikimedia.org/wikipedia/',
  'https://raw.githubusercontent.com/PokeAPI/sprites/',
  'https://static.wikia.nocookie.net/',
];
export function isAllowedImage(u: unknown): u is string {
  return typeof u === 'string' && IMAGE_PREFIXES.some((p) => u.startsWith(p)) && !u.includes('..') && u.length <= 500 && !/[\s"'<>]/.test(u);
}

/** Codes d'erreur renvoyés par la base (RAISE EXCEPTION) et par le mode démo. */
export const ERROR_MESSAGES: Record<string, string> = {
  non_connecte: 'Vous n’êtes plus connecté : reconnectez-vous.',
  deja_pris: 'Ce personnage est déjà choisi par quelqu’un. Pour l’avoir, il faut le gagner en duel !',
  deja_a_vous: 'Ce personnage est déjà à vous.',
  top_absent: 'Choisissez d’abord la taille de votre top (de 1 à 5).',
  top_plein: 'Votre top est complet : retirez d’abord un personnage.',
  rang_invalide: 'Place invalide dans le top.',
  rang_occupe: 'Cette place est déjà prise dans votre top : libérez-la d’abord.',
  pas_proprietaire: 'Ce personnage n’est pas à vous.',
  en_jeu: 'Ce personnage est mis en jeu dans un duel en cours : attendez la fin du duel.',
  reserve_seulement_duel: 'Seuls les personnages gagnés en duel peuvent aller en réserve.',
  adversaire_invalide: 'Adversaire invalide.',
  duel_introuvable: 'Duel introuvable.',
  action_interdite: 'Vous ne pouvez pas faire cette action sur ce duel.',
  etat_invalide: 'Le duel a changé entre-temps : rechargez la page.',
  gagnant_invalide: 'Le gagnant doit être l’un des deux joueurs.',
  liste_invalide: 'Liste inconnue.',
  trop_d_elements: `Une liste contient au plus ${RANKING_SIZE} œuvres.`,
  doublon: 'Cette œuvre est déjà dans la liste.',
  type_invalide: 'Cette œuvre ne correspond pas à cette liste.',
  donnees_invalides: 'Données invalides.',
  profil_invalide: 'Réglage refusé : image ou cadrage invalide.',
  nom_invalide: 'Le pseudo doit faire entre 1 et 30 caractères.',
  place_pokemon: 'Place invalide : l’équipe compte 6 places, de 1 à 6.',
  jeu_retire: 'Ce jeu Pokémon n’est plus proposé : choisissez-en un autre.',
  univers_different: 'On ne mise que des personnages du même sujet (anime contre anime, jeu contre jeu, Pokémon contre Pokémon).',
  jeux_a_installer: 'Les jeux vidéo ne sont pas encore activés : suivez l’étape « Jeux vidéo » du guide (docs/HEBERGEMENT.md).',
  jeux_injoignable: 'Le relais des jeux vidéo ne répond pas : vérifiez votre connexion, ou qu’il est bien installé (guide, étape « Jeux vidéo »).',
  jeux_refuse: 'Le relais des jeux vidéo refuse l’appel. Reconnectez-vous ; si ça continue, l’administrateur peut le tester dans la page Administration.',
  jeux_igdb: 'IGDB (la base des jeux vidéo) ne répond pas pour l’instant. Réessayez dans un moment.',
  jeux_indisponibles: 'Les jeux vidéo demandent le mode connecté (Supabase) : ils ne sont pas disponibles en démo.',
  reserve_admin: 'Réservé à l’administrateur de la famille.',
  membre_introuvable: 'Ce membre n’existe pas.',
  email_invalide: 'Adresse e-mail invalide.',
  email_pris: 'Cette adresse e-mail a déjà un compte.',
  mdp_trop_court: `Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`,
  mdp_faible: 'Mot de passe trop faible : mélangez lettres, chiffres et symboles.',
  compte_introuvable: 'Ce compte n’existe plus : rechargez la page.',
  compte_soi_meme: 'Vous ne pouvez pas supprimer votre propre compte.',
  compte_admin: 'Ce membre est administrateur : retirez-lui d’abord ce rôle (en SQL, voir le guide).',
  comptes_a_installer: 'La gestion des comptes n’est pas encore installée : suivez l’étape « Comptes » du guide (docs/HEBERGEMENT.md).',
  comptes_cle: 'La fonction « comptes » ne trouve pas la clé secrète de Supabase : voir l’étape « Comptes » du guide.',
  comptes_refuse: 'Supabase refuse l’appel avant la fonction « comptes » : désactivez « Verify JWT » dans ses réglages (guide, étape « Comptes »).',
  comptes_indisponible: 'Le service des comptes de Supabase répond mal : réessayez dans un moment.',
  comptes_injoignable: 'La fonction « comptes » ne répond pas : vérifiez votre connexion, puis réessayez.',
  base_a_mettre_a_jour: 'La base en ligne doit être mise à jour : relancez supabase/schema.sql dans Supabase (SQL Editor, bouton Run).',
};

export class GameError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'GameError';
    this.code = code;
  }
}

/** Message lisible pour une erreur de la base, du mode démo ou du réseau. */
export function errorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const code = e instanceof GameError ? e.code : raw.trim();
  if (ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (/duplicate key|23505/.test(raw)) return ERROR_MESSAGES.deja_pris;
  if (/fetch|network|load failed/i.test(raw)) return 'Connexion impossible : vérifiez votre accès à Internet.';
  return 'Une erreur est survenue. Réessayez dans un instant.';
}

// ---------- Tops de personnages ----------

/** Première place libre d'un top de `size` places, ou null. */
export function firstFreeRank(taken: (number | null)[], size: number): number | null {
  for (let r = 1; r <= size; r += 1) if (!taken.includes(r)) return r;
  return null;
}

/** Ce que devient chaque personnage quand on réduit un top : gardé, en réserve (gagné en duel) ou libéré. */
export function shrinkEffect(claims: Pick<Claim, 'characterId' | 'rank' | 'acquiredVia'>[], size: number): { release: number[]; reserve: number[] } {
  const release: number[] = [];
  const reserve: number[] = [];
  for (const c of claims) {
    if (c.rank === null || c.rank <= size) continue;
    (c.acquiredVia === 'duel' ? reserve : release).push(c.characterId);
  }
  return { release, reserve };
}

// ---------- Listes Top 10 ----------

export function rankingKeyValid(key: string): key is RankingKey {
  return key === 'anime' || key === 'manga' || key === 'all' || key === 'jeux' || key === 'pokemon' || (key.startsWith('genre:') && GENRE_IDS.has(key.slice(6)));
}

export function rankingLabel(key: RankingKey): string {
  if (key === 'anime') return 'Top 10 anime';
  if (key === 'manga') return 'Top 10 manga';
  if (key === 'all') return 'Top 10 tout confondu';
  if (key === 'jeux') return 'Top 10 jeux vidéo';
  if (key === 'pokemon') return 'Top 10 jeux Pokémon';
  return `Top 10 ${genreLabel(key.slice(6))}`;
}

/** Types d'œuvres acceptés par une liste. */
export function rankingAccepts(key: RankingKey, type: MediaType): boolean {
  if (key === 'anime') return type === 'ANIME';
  if (key === 'manga') return type === 'MANGA';
  if (key === 'jeux') return type === 'JEU';
  if (key === 'pokemon') return type === 'POKEJEU';
  return type === 'ANIME' || type === 'MANGA';
}

/** Listes Top 10 d'un sujet (les listes par genre en plus pour les anime). */
export function rankingKeysOf(universe: 'anime' | 'jeux' | 'pokemon'): RankingKey[] {
  return universe === 'anime' ? ['anime', 'manga', 'all'] : universe === 'jeux' ? ['jeux'] : ['pokemon'];
}

/** Sujet d'une liste Top 10. */
export function rankingUniverse(key: RankingKey): 'anime' | 'jeux' | 'pokemon' {
  return key === 'jeux' ? 'jeux' : key === 'pokemon' ? 'pokemon' : 'anime';
}

/** Déplace l'élément `index` de `delta` places (−1 : monter, +1 : descendre). */
export function move<T>(list: readonly T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

// ---------- Liste « vu / lu » ----------

export const LIBRARY_STATUSES: readonly LibraryStatus[] = ['termine', 'en_cours', 'a_voir', 'abandonne'];

export function statusLabel(status: LibraryStatus, type: MediaType): string {
  const verb = type === 'ANIME' ? ['Vu', 'À voir'] : type === 'MANGA' ? ['Lu', 'À lire'] : ['Fini', 'À jouer'];
  switch (status) {
    case 'termine':
      return verb[0];
    case 'en_cours':
      return 'En cours';
    case 'a_voir':
      return verb[1];
    case 'abandonne':
      return 'Abandonné';
  }
}

// ---------- Duels ----------

export const ACTIVE_DUEL: readonly DuelStatus[] = ['propose', 'en_cours', 'a_confirmer'];

export function isActive(d: Pick<Duel, 'status'>): boolean {
  return ACTIVE_DUEL.includes(d.status);
}

/** Personnages bloqués par un duel en cours (ni libérables, ni misables ailleurs). */
export function lockedCharacters(duels: Pick<Duel, 'status' | 'challengerCharacter' | 'opponentCharacter'>[]): Set<number> {
  const s = new Set<number>();
  for (const d of duels) {
    if (!isActive(d)) continue;
    s.add(d.challengerCharacter.id);
    s.add(d.opponentCharacter.id);
  }
  return s;
}

export type DuelAction = 'accepter' | 'refuser' | 'annuler' | 'declarer' | 'confirmer' | 'contester';

/** Actions possibles pour `userId` sur un duel. */
export function duelActions(d: Pick<Duel, 'status' | 'challengerId' | 'opponentId' | 'reportedBy'>, userId: string): DuelAction[] {
  const player = userId === d.challengerId || userId === d.opponentId;
  if (!player) return [];
  switch (d.status) {
    case 'propose':
      return userId === d.opponentId ? ['accepter', 'refuser'] : ['annuler'];
    case 'en_cours':
      return ['declarer'];
    case 'a_confirmer':
      return userId === d.reportedBy ? [] : ['confirmer', 'contester'];
    default:
      return [];
  }
}

export function duelStatusLabel(status: DuelStatus): string {
  return {
    propose: 'Défi envoyé',
    refuse: 'Refusé',
    annule: 'Annulé',
    en_cours: 'À jouer',
    a_confirmer: 'Résultat à confirmer',
    termine: 'Terminé',
  }[status];
}

/** Couleur stable d'un membre, tirée de son identifiant. */
const COLORS = ['#f472b6', '#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#fb923c'];
export function memberColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function validName(name: string): boolean {
  const n = name.trim();
  return n.length >= 1 && n.length <= 30;
}

/** Adresse e-mail plausible (même vérification que la fonction « comptes »). */
export function validEmail(email: string): boolean {
  const e = email.trim();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}
