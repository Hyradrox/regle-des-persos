/**
 * Accès aux données de la famille. Deux implémentations :
 * - SupabaseBackend (src/backend/supabase.ts) : la vraie base, partagée par toute la famille ;
 * - DemoBackend (src/backend/demo.ts) : famille fictive enregistrée dans ce navigateur, utilisée tant
 *   que Supabase n'est pas configuré et par les tests de bout en bout.
 * Les règles (personnage unique, duels) sont appliquées par la base en ligne, et reproduites en démo.
 */
import type { AnimeTop, CharacterRef, Claim, Duel, FamilyBackup, FamilySettings, JeuxDiagnostic, LibraryEntry, LibraryStatus, Me, MediaRef, Member, ProfilePatch, RankingEntry, RankingKey, TopCharacter, TopSize } from '../types';
import type { JeuxRequest } from '../../supabase/functions/jeux';
import type { Universe } from '../domain/universe';

export interface LibraryInput extends MediaRef {
  status: LibraryStatus;
  score: number | null;
  progress: number | null;
}

export interface Backend {
  readonly mode: 'supabase' | 'demo';

  // Session
  currentUser(): Promise<Me | null>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  changePassword(password: string): Promise<void>;
  onAuthChange(cb: () => void): () => void;

  // Membres
  listMembers(): Promise<Member[]>;
  /** Pseudo, avatar et son cadrage, bannière, images du menu : seuls les champs donnés changent. */
  updateProfile(p: ProfilePatch): Promise<void>;

  // Personnages et tops par anime
  claimsForAnime(animeId: number): Promise<Claim[]>;
  claimsForCharacters(ids: number[]): Promise<Claim[]>;
  claimsOf(userId: string): Promise<Claim[]>;
  recentClaims(limit: number): Promise<Claim[]>;
  topsOf(userId: string): Promise<AnimeTop[]>;
  setTopSize(anime: MediaRef, size: TopSize): Promise<void>;
  /** rank null : première place libre. */
  claimCharacter(anime: MediaRef, character: CharacterRef, rank: number | null): Promise<void>;
  releaseCharacter(characterId: number): Promise<void>;
  /** Change la place d'un de ses personnages (échange si la place est prise) ; null : réserve. */
  moveCharacter(characterId: number, rank: number | null): Promise<void>;

  // Top 10 personnages de tous les temps (tournoi), parmi ses propres personnages
  topCharactersOf(userId: string): Promise<TopCharacter[]>;
  /** Jeux vidéo : demande au relais IGDB (fonction Supabase « jeux »). */
  jeux(request: JeuxRequest): Promise<unknown>;
  /** Vrai si la base en ligne n'a pas reçu la dernière version de supabase/schema.sql. */
  schemaOutdated(): Promise<boolean>;

  // Réglages et administration (les fonctions admin* et setGamesSource : administrateur seulement)
  /** Réglages de la famille ; null si la base ne les a pas encore (ancienne version). */
  settings(): Promise<FamilySettings | null>;
  setGamesSource(source: FamilySettings['gamesSource']): Promise<void>;
  adminSetCanSort(userId: string, value: boolean): Promise<void>;
  /** Annule un duel bloqué (proposé, en cours ou à confirmer). */
  adminCancelDuel(duelId: string): Promise<void>;
  /** Essaie le relais IGDB et dit ce qui ne va pas. */
  testJeux(): Promise<JeuxDiagnostic>;
  /** Toutes les données de la famille, pour une sauvegarde. */
  exportAll(): Promise<FamilyBackup>;

  /** Top 10 de tous les temps d'un sujet (les autres sujets ne changent pas). */
  setTopCharacters(characterIds: number[], universe?: Universe): Promise<void>;

  // Listes Top 10
  rankingsOf(userId: string): Promise<Partial<Record<RankingKey, RankingEntry[]>>>;
  setRanking(key: RankingKey, items: MediaRef[]): Promise<void>;

  // Liste « vu / lu »
  libraryOf(userId: string): Promise<LibraryEntry[]>;
  saveLibrary(entry: LibraryInput): Promise<void>;
  removeLibrary(mediaId: number): Promise<void>;

  // Duels
  listDuels(): Promise<Duel[]>;
  createDuel(p: { opponentId: string; myCharacterId: number; theirCharacterId: number }): Promise<string>;
  respondDuel(id: string, accept: boolean): Promise<void>;
  cancelDuel(id: string): Promise<void>;
  reportDuel(id: string, winnerId: string): Promise<void>;
  confirmDuel(id: string, agree: boolean): Promise<void>;
}
