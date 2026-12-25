/**
 * Modèle de données de l'application. Identifiants d'œuvres et de personnages : ceux d'AniList pour
 * les anime et manga ; pour les jeux vidéo et Pokémon, rangés par plages (src/domain/universe.ts).
 */
import type { AvatarFrame, Banner, MenuImages, ThemeLevel } from './domain/profile';
import type { Universe } from './domain/universe';

/** ANIME, MANGA (AniList), JEU (IGDB), POKEJEU (jeu Pokémon, PokéAPI). */
export type MediaType = 'ANIME' | 'MANGA' | 'JEU' | 'POKEJEU';

/** Œuvre (anime ou manga) telle que gardée dans la base : un instantané suffisant pour l'afficher. */
export interface MediaRef {
  id: number;
  type: MediaType;
  title: string;
  image: string;
}

export interface CharacterRef {
  id: number;
  name: string;
  image: string;
}

/** Détails d'une œuvre, lus dans AniList. */
export interface MediaDetail extends MediaRef {
  titleRomaji: string;
  titleNative: string | null;
  banner: string | null;
  genres: string[];
  description: string;
  format: string | null;
  year: number | null;
  episodes: number | null;
  chapters: number | null;
  score: number | null;
  status: string | null;
}

export interface CharacterNode extends CharacterRef {
  nativeName: string | null;
  role: 'MAIN' | 'SUPPORTING' | 'BACKGROUND' | null;
  /** Nombre de fans sur AniList (tri des personnages fusionnés). */
  favourites?: number;
}

export interface Page<T> {
  items: T[];
  hasNext: boolean;
  page: number;
}

// ---------- Données de la famille ----------

export interface Member {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  color: string;
  /** Peut choisir l'ordre des anime (Explorer, Défilé) ; sinon, les plus populaires d'abord. */
  canSort: boolean;
  /** Administrateur de la famille (page Administration). */
  isAdmin: boolean;
  /** Cadrage de l'avatar (point visé et zoom). */
  avatarFrame: AvatarFrame;
  banner: Banner | null;
  /** Images de personnages à la place des icônes du menu. */
  menuImages: MenuImages;
  /** Thème : image du personnage dont l'application prend les couleurs (et qu'on voit en fond). */
  theme: string | null;
  /** Image du fond (couverture ou bannière liée au personnage) ; sinon, le personnage lui-même. */
  themeBackground: string | null;
  themeLevel: ThemeLevel;
}

/** Modification du profil : seuls les champs donnés changent. */
export interface ProfilePatch {
  displayName?: string;
  avatarUrl?: string | null;
  avatarFrame?: AvatarFrame;
  banner?: Banner | null;
  menuImages?: MenuImages;
  theme?: string | null;
  themeBackground?: string | null;
  themeLevel?: ThemeLevel;
}

/** Personnage possédé : un personnage n'appartient qu'à une seule personne. */
export interface Claim {
  characterId: number;
  characterName: string;
  characterImage: string;
  ownerId: string;
  animeId: number;
  animeTitle: string;
  animeImage: string;
  /** Place dans le top de l'anime (1 à 5) ; null : gagné en duel, en réserve. */
  rank: number | null;
  acquiredVia: 'choix' | 'duel';
  acquiredAt: string;
}

/** 1 à 5 (anime, jeux) ; 6 : équipe Pokémon (légendaires compris). */
export type TopSize = 1 | 2 | 3 | 4 | 5 | 6;

/** Top 10 personnages de tous les temps (résultat du tournoi). */
export interface TopCharacter {
  rank: number;
  characterId: number;
  characterName: string;
  characterImage: string;
  animeTitle: string;
}

/** Taille du top choisie par une personne pour un anime. */
export interface AnimeTop {
  userId: string;
  animeId: number;
  animeTitle: string;
  animeImage: string;
  size: TopSize;
}

/** Listes « Top 10 » : anime, manga, tout confondu, par genre ; jeux vidéo ; jeux Pokémon. */
export type RankingKey = 'anime' | 'manga' | 'all' | 'jeux' | 'pokemon' | `genre:${string}`;

export interface RankingEntry extends MediaRef {
  rank: number;
}

export type LibraryStatus = 'termine' | 'en_cours' | 'a_voir' | 'abandonne';

export interface LibraryEntry extends MediaRef {
  userId: string;
  status: LibraryStatus;
  score: number | null;
  progress: number | null;
  updatedAt: string;
}

export type GameId = 'smash' | 'fifa' | 'combat_anime' | 'mario_kart' | 'wii_sports';

/**
 * Duel : chacun mise un personnage ; la roue tire le jeu à l'acceptation ; on joue pour de vrai ;
 * l'un déclare le gagnant, l'autre confirme ; le gagnant prend le personnage du perdant.
 */
/** Réglages de la famille, choisis par l'administrateur. */
export interface FamilySettings {
  /** Source des jeux vidéo : Wikidata (sans clé) ou IGDB (relais « jeux »). */
  gamesSource: 'wikidata' | 'igdb';
}

/** Résultat du test du relais IGDB (page Administration). */
export type JeuxDiagnostic = { ok: true; games: number } | { ok: false; code: 'absente' | 'secrets' | 'refus_supabase' | 'session' | 'twitch' | 'igdb' | 'injoignable' | 'demo' };

/** Compte de connexion d'un membre (page Administration, fonction « comptes »). */
export interface Account {
  id: string;
  email: string;
  createdAt: string | null;
  lastSignInAt: string | null;
}

/**
 * Données à supprimer (page Administration). userId absent : toute la famille.
 * - oeuvre : le top d'une œuvre (workId) et ses personnages ;
 * - sujet : tout un sujet (tops, personnages, Top 10, listes, vu / lu / joué ; pour toute la
 *   famille, aussi l'historique des duels) ;
 * - jeux_retires : les équipes des jeux Pokémon qui ne sont plus proposés.
 */
export type DeleteRequest =
  | { scope: 'oeuvre'; universe: Universe; workId: number; userId?: string }
  | { scope: 'sujet'; universe: Universe; userId?: string }
  | { scope: 'jeux_retires'; universe: 'pokemon'; userId?: string };

/** Nombre de lignes supprimées, par sorte de données. */
export interface DeleteResult {
  tops: number;
  personnages: number;
  top10: number;
  classements: number;
  liste: number;
  duels: number;
}

/** Sauvegarde de toutes les données de la famille (fichier JSON). */
export interface FamilyBackup {
  application: 'regle-des-persos';
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

export type DuelStatus = 'propose' | 'refuse' | 'annule' | 'en_cours' | 'a_confirmer' | 'termine';

export interface Duel {
  id: string;
  challengerId: string;
  opponentId: string;
  challengerCharacter: CharacterRef;
  opponentCharacter: CharacterRef;
  status: DuelStatus;
  game: GameId | null;
  reportedBy: string | null;
  reportedWinner: string | null;
  winnerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Me {
  id: string;
  email: string;
}
