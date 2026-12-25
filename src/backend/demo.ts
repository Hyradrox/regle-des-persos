/**
 * Mode démo : une famille fictive dont les données restent dans ce navigateur. Il sert tant que
 * Supabase n'est pas configuré, et pour les tests de bout en bout. Les règles reproduisent celles
 * de supabase/schema.sql (mêmes codes d'erreur) ; tests/demo.test.ts vérifie les mêmes parties.
 */
import { GAME_IDS } from '../domain/games';
import { ACTIVE_DUEL, GameError, isAllowedImage, memberColor, MIN_PASSWORD, rankingAccepts, rankingKeyValid, RANKING_SIZE, SCHEMA_VERSION, TOP_SIZES, validEmail, validName } from '../domain/rules';
import { DEFAULT_FRAME, validBannerUrl, validFrame, validImageUrl, validMenuImages } from '../domain/profile';
import type { Account, AnimeTop, CharacterRef, Claim, DeleteRequest, DeleteResult, Duel, FamilyBackup, FamilySettings, JeuxDiagnostic, LibraryEntry, Me, MediaRef, Member, ProfilePatch, RankingEntry, RankingKey, TopCharacter, TopSize } from '../types';
import { emitChange } from './events';
import type { Backend, LibraryInput } from './types';
import { freePokemonRank, isRetiredPokemonWork, pokemonGameAllowed, pokemonRankAllowed, TEAM_SIZE } from '../domain/pokemon';
import { decodePokemonClaim, isUniverse, pokemonGameOf, pokemonGameWork, universeOf, universeTypes, type Universe } from '../domain/universe';
import type { JeuxRequest } from '../../supabase/functions/jeux';

export const DEMO_KEY = 'regle-des-persos:demo:v1';

/** Alex est l'administrateur et peut choisir l'ordre des anime. */
export const DEMO_MEMBERS: { id: string; email: string; name: string; canSort?: boolean; isAdmin?: boolean }[] = [
  { id: 'demo-0001-alex', email: 'alex@demo.local', name: 'Alex', canSort: true, isAdmin: true },
  { id: 'demo-0002-sam', email: 'sam@demo.local', name: 'Sam' },
  { id: 'demo-0003-charlie', email: 'charlie@demo.local', name: 'Charlie' },
  { id: 'demo-0004-robin', email: 'robin@demo.local', name: 'Robin' },
];

interface DemoState {
  me: string | null;
  members: Member[];
  tops: AnimeTop[];
  claims: Claim[];
  rankings: { userId: string; key: RankingKey; entries: RankingEntry[] }[];
  library: LibraryEntry[];
  duels: Duel[];
  topCharacters?: { userId: string; entries: TopCharacter[] }[];
  /** Droit de trier accordé ou retiré par l'administrateur (sinon : DEMO_MEMBERS). */
  canSort?: Record<string, boolean>;
  settings?: FamilySettings;
  /** Comptes de connexion (sinon : DEMO_MEMBERS). Le mot de passe n'est pas vérifié en démo. */
  accounts?: Account[];
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Stockage en mémoire si le navigateur refuse localStorage (navigation privée…). */
export function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

function fresh(): DemoState {
  return {
    me: null,
    members: DEMO_MEMBERS.map((m) => ({ id: m.id, displayName: m.name, avatarUrl: null, color: memberColor(m.id), canSort: Boolean(m.canSort), isAdmin: Boolean(m.isAdmin), avatarFrame: DEFAULT_FRAME, banner: null, menuImages: {}, theme: null, themeBackground: null, themeLevel: 1 })),
    tops: [],
    claims: [],
    rankings: [],
    library: [],
    duels: [],
  };
}

const validImage = (u: string) => isAllowedImage(u);
const validTitle = (t: string, max = 300) => typeof t === 'string' && t.length >= 1 && t.length <= max;
const clone = <T>(v: T): T => structuredClone(v);

export class DemoBackend implements Backend {
  readonly mode = 'demo' as const;
  private state: DemoState;
  private readonly store: KeyValueStore;
  private readonly random: () => number;
  private readonly auth = new Set<() => void>();
  private seq = 0;

  constructor(store: KeyValueStore, random: () => number = Math.random) {
    this.store = store;
    this.random = random;
    this.state = DemoBackend.load(store) ?? fresh();
  }

  private save(): void {
    try {
      this.store.setItem(DEMO_KEY, JSON.stringify(this.state));
    } catch {
      /* stockage plein : la démo continue en mémoire */
    }
    emitChange();
  }

  private now(): string {
    // Horodatages strictement croissants (tri de l'activité récente).
    this.seq += 1;
    return new Date(Date.now() + this.seq).toISOString();
  }

  private uid(): string {
    const u = this.state.me;
    if (!u || !this.state.members.some((m) => m.id === u)) throw new GameError('non_connecte');
    return u;
  }

  private locked(characterId: number): boolean {
    return this.state.duels.some((d) => ACTIVE_DUEL.includes(d.status) && (d.challengerCharacter.id === characterId || d.opponentCharacter.id === characterId));
  }

  private topOf(userId: string, animeId: number): AnimeTop | undefined {
    return this.state.tops.find((t) => t.userId === userId && t.animeId === animeId);
  }

  /** Première place libre (Pokémon : l'équipe de 6, légendaires compris). */
  private freeRank(userId: string, animeId: number, size: number, characterId: number): number | null {
    const taken = this.state.claims.filter((c) => c.ownerId === userId && c.animeId === animeId).map((c) => c.rank);
    if (universeOf(characterId) === 'pokemon') return freePokemonRank(taken);
    for (let r = 1; r <= size; r += 1) if (!taken.includes(r)) return r;
    return null;
  }

  /** Place permise (comme `rank_allowed` dans la base). */
  private rankAllowed(characterId: number, rank: number, size: number): boolean {
    return universeOf(characterId) === 'pokemon' ? pokemonRankAllowed(rank) : rank >= 1 && rank <= size;
  }

  private static load(store: KeyValueStore): DemoState | null {
    try {
      const raw = store.getItem(DEMO_KEY);
      const state = raw ? (JSON.parse(raw) as DemoState) : null;
      return state && Array.isArray(state.members) ? DemoBackend.upgrade(state) : null;
    } catch {
      return null;
    }
  }

  /**
   * Démo enregistrée avec une ancienne version, comme la mise à jour de la base (version 6) : les
   * Pokémon des anciennes places 7 (légendaire) et 8 (fabuleux) entrent dans l'équipe s'il reste
   * de la place ; sinon, gagnés en duel, ils passent en réserve, et choisis, ils sont rendus.
   */
  private static upgrade(state: DemoState): DemoState {
    const old = state.claims.filter((c) => c.characterId >= 2_000_000_000 && c.rank !== null && c.rank > TEAM_SIZE).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
    for (const c of old) {
      const taken = state.claims.filter((x) => x.ownerId === c.ownerId && x.animeId === c.animeId).map((x) => x.rank);
      const free = freePokemonRank(taken);
      if (free !== null) c.rank = free;
      else if (c.acquiredVia === 'duel') c.rank = null;
      else {
        for (const d of state.duels) if (ACTIVE_DUEL.includes(d.status) && (d.challengerCharacter.id === c.characterId || d.opponentCharacter.id === c.characterId)) d.status = 'annule';
        state.claims = state.claims.filter((x) => x !== c);
      }
    }
    return state;
  }

  /** Remet la démo à zéro (bouton du profil en mode démo). */
  reset(): void {
    const me = this.state.me;
    this.state = fresh();
    this.state.me = me;
    this.save();
  }

  // ---------- session ----------

  /** Comptes de connexion : ceux de DEMO_MEMBERS, plus ceux créés par l'administrateur. */
  private accountList(): Account[] {
    return (this.state.accounts ??= DEMO_MEMBERS.map((m) => ({ id: m.id, email: m.email, createdAt: null, lastSignInAt: null })));
  }

  async currentUser(): Promise<Me | null> {
    const a = this.accountList().find((x) => x.id === this.state.me);
    return a && this.state.members.some((m) => m.id === a.id) ? { id: a.id, email: a.email } : null;
  }

  async signIn(email: string): Promise<void> {
    const a = this.accountList().find((x) => x.email === email.trim().toLowerCase());
    if (!a || !this.state.members.some((m) => m.id === a.id)) throw Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials' });
    this.state.me = a.id;
    a.lastSignInAt = new Date().toISOString();
    this.save();
    for (const fn of this.auth) fn();
  }

  async signOut(): Promise<void> {
    this.state.me = null;
    this.save();
    for (const fn of this.auth) fn();
  }

  async changePassword(): Promise<void> {
    this.uid();
  }

  onAuthChange(cb: () => void): () => void {
    this.auth.add(cb);
    return () => this.auth.delete(cb);
  }

  // ---------- membres ----------

  async listMembers(): Promise<Member[]> {
    // Les droits viennent de DEMO_MEMBERS (et pas d'une ancienne démo enregistrée), sauf le droit
    // de trier changé par l'administrateur.
    const demo = (id: string) => DEMO_MEMBERS.find((d) => d.id === id);
    const canSort = (id: string) => this.state.canSort?.[id] ?? Boolean(demo(id)?.canSort);
    const isAdmin = (id: string) => Boolean(demo(id)?.isAdmin);
    // Une démo enregistrée avant la personnalisation : valeurs par défaut.
    return clone(
      [...this.state.members]
        .map((m: Partial<Member> & Pick<Member, 'id' | 'displayName' | 'avatarUrl' | 'color'>) => ({ ...m, avatarFrame: m.avatarFrame ?? DEFAULT_FRAME, banner: m.banner ?? null, menuImages: m.menuImages ?? {}, theme: m.theme ?? null, themeBackground: m.themeBackground ?? null, themeLevel: m.themeLevel ?? 1, canSort: canSort(m.id), isAdmin: isAdmin(m.id) }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    );
  }

  async updateProfile(p: ProfilePatch): Promise<void> {
    const u = this.uid();
    // Mêmes limites que les contraintes de la table profiles.
    if (p.displayName !== undefined && !validName(p.displayName)) throw new GameError('nom_invalide');
    if (p.avatarUrl !== undefined && p.avatarUrl !== null && !validImage(p.avatarUrl)) throw new GameError('profil_invalide');
    if (p.avatarFrame && !validFrame(p.avatarFrame)) throw new GameError('profil_invalide');
    if (p.banner && (!validBannerUrl(p.banner.url) || !Number.isInteger(p.banner.y) || p.banner.y < 0 || p.banner.y > 100)) throw new GameError('profil_invalide');
    if (p.menuImages && !validMenuImages(p.menuImages)) throw new GameError('profil_invalide');
    if (p.theme && !validImageUrl(p.theme)) throw new GameError('profil_invalide');
    if (p.themeBackground && !validImageUrl(p.themeBackground)) throw new GameError('profil_invalide');
    if (p.themeLevel !== undefined && ![0, 1, 2].includes(p.themeLevel)) throw new GameError('profil_invalide');
    const m = this.state.members.find((x) => x.id === u);
    if (m) {
      if (p.displayName !== undefined) m.displayName = p.displayName.trim();
      if (p.avatarUrl !== undefined) m.avatarUrl = p.avatarUrl;
      if (p.avatarFrame) m.avatarFrame = { ...p.avatarFrame };
      if (p.banner !== undefined) m.banner = p.banner ? { ...p.banner } : null;
      if (p.menuImages !== undefined) m.menuImages = { ...p.menuImages };
      if (p.theme !== undefined) m.theme = p.theme;
      if (p.themeBackground !== undefined) m.themeBackground = p.themeBackground;
      if (p.themeLevel !== undefined) m.themeLevel = p.themeLevel;
    }
    this.save();
  }

  // ---------- personnages ----------

  async claimsForAnime(animeId: number): Promise<Claim[]> {
    return clone(this.state.claims.filter((c) => c.animeId === animeId));
  }

  async claimsForCharacters(ids: number[]): Promise<Claim[]> {
    const s = new Set(ids);
    return clone(this.state.claims.filter((c) => s.has(c.characterId)));
  }

  async claimsOf(userId: string): Promise<Claim[]> {
    return clone(this.state.claims.filter((c) => c.ownerId === userId).sort((a, b) => a.animeTitle.localeCompare(b.animeTitle) || (a.rank ?? 99) - (b.rank ?? 99)));
  }

  async recentClaims(limit: number): Promise<Claim[]> {
    return clone([...this.state.claims].sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt)).slice(0, limit));
  }

  async topsOf(userId: string): Promise<AnimeTop[]> {
    return clone(this.state.tops.filter((t) => t.userId === userId));
  }

  async setTopSize(anime: MediaRef, size: TopSize): Promise<void> {
    const u = this.uid();
    // Pokémon : toujours une équipe de 6 ; anime et jeux : de 1 à 5.
    const pokemon = universeOf(anime.id) === 'pokemon';
    if (pokemon ? size !== TEAM_SIZE : !TOP_SIZES.includes(size)) throw new GameError('rang_invalide');
    if (isRetiredPokemonWork(anime.id)) throw new GameError('jeu_retire');
    if (!validTitle(anime.title) || !validImage(anime.image) || !(anime.id > 0)) throw new GameError('donnees_invalides');
    const mine = this.state.claims.filter((c) => c.ownerId === u && c.animeId === anime.id);
    if (mine.some((c) => c.rank !== null && c.rank > size && this.locked(c.characterId))) throw new GameError('en_jeu');
    const top = this.topOf(u, anime.id);
    if (top) Object.assign(top, { size, animeTitle: anime.title, animeImage: anime.image });
    else this.state.tops.push({ userId: u, animeId: anime.id, animeTitle: anime.title, animeImage: anime.image, size });
    for (const c of mine) if (c.rank !== null && c.rank > size && c.acquiredVia === 'duel') c.rank = null;
    this.state.claims = this.state.claims.filter((c) => !(c.ownerId === u && c.animeId === anime.id && c.rank !== null && c.rank > size && c.acquiredVia === 'choix'));
    this.save();
  }

  async claimCharacter(anime: MediaRef, character: CharacterRef, rank: number | null): Promise<void> {
    const u = this.uid();
    const pokemon = universeOf(character.id) === 'pokemon';
    if (universeOf(character.id) !== universeOf(anime.id) || (pokemon && decodePokemonClaim(character.id).game !== pokemonGameOf(anime.id))) throw new GameError('donnees_invalides');
    if (isRetiredPokemonWork(anime.id)) throw new GameError('jeu_retire');
    const top = this.topOf(u, anime.id);
    if (!top) throw new GameError('top_absent');
    const owner = this.state.claims.find((c) => c.characterId === character.id)?.ownerId;
    if (owner === u) throw new GameError('deja_a_vous');
    if (owner) throw new GameError('deja_pris');
    let r = rank;
    if (r === null) {
      r = this.freeRank(u, anime.id, top.size, character.id);
      if (r === null) throw new GameError('top_plein');
    } else if (!this.rankAllowed(character.id, r, top.size)) {
      throw new GameError(pokemon ? 'place_pokemon' : 'rang_invalide');
    } else if (this.state.claims.some((c) => c.ownerId === u && c.animeId === anime.id && c.rank === r)) {
      throw new GameError('rang_occupe');
    }
    if (!validTitle(character.name, 200) || !validImage(character.image) || !validTitle(anime.title) || !validImage(anime.image)) throw new GameError('donnees_invalides');
    this.state.claims.push({
      characterId: character.id,
      characterName: character.name,
      characterImage: character.image,
      ownerId: u,
      animeId: anime.id,
      animeTitle: anime.title,
      animeImage: anime.image,
      rank: r,
      acquiredVia: 'choix',
      acquiredAt: this.now(),
    });
    this.save();
  }

  async releaseCharacter(characterId: number): Promise<void> {
    const u = this.uid();
    const c = this.state.claims.find((x) => x.characterId === characterId);
    if (!c || c.ownerId !== u) throw new GameError('pas_proprietaire');
    if (this.locked(characterId)) throw new GameError('en_jeu');
    this.state.claims = this.state.claims.filter((x) => x.characterId !== characterId);
    this.save();
  }

  async moveCharacter(characterId: number, rank: number | null): Promise<void> {
    const u = this.uid();
    const c = this.state.claims.find((x) => x.characterId === characterId && x.ownerId === u);
    if (!c) throw new GameError('pas_proprietaire');
    if (rank === null) {
      if (c.acquiredVia !== 'duel') throw new GameError('reserve_seulement_duel');
      c.rank = null;
      this.save();
      return;
    }
    const top = this.topOf(u, c.animeId);
    if (!top) throw new GameError('top_absent');
    if (!this.rankAllowed(c.characterId, rank, top.size)) throw new GameError('rang_invalide');
    if (c.rank === rank) return;
    const other = this.state.claims.find((x) => x.ownerId === u && x.animeId === c.animeId && x.rank === rank);
    if (other) {
      if (c.rank !== null && !this.rankAllowed(other.characterId, c.rank, top.size)) throw new GameError('rang_occupe');
      if (c.rank === null && other.acquiredVia !== 'duel') throw new GameError('rang_occupe');
      other.rank = c.rank;
    }
    c.rank = rank;
    this.save();
  }

  /** Démo : les règles sont dans le code, toujours à jour. */
  async schemaOutdated(): Promise<boolean> {
    return false;
  }

  // ---------- réglages et administration ----------

  private requireAdmin(): string {
    const u = this.uid();
    if (!DEMO_MEMBERS.find((d) => d.id === u)?.isAdmin) throw new GameError('reserve_admin');
    return u;
  }

  async settings(): Promise<FamilySettings | null> {
    return clone(this.state.settings ?? { gamesSource: 'wikidata' });
  }

  async setGamesSource(source: FamilySettings['gamesSource']): Promise<void> {
    this.requireAdmin();
    if (source !== 'wikidata' && source !== 'igdb') throw new GameError('donnees_invalides');
    this.state.settings = { gamesSource: source };
    this.save();
  }

  async adminSetCanSort(userId: string, value: boolean): Promise<void> {
    this.requireAdmin();
    if (typeof value !== 'boolean') throw new GameError('donnees_invalides');
    if (!this.state.members.some((m) => m.id === userId)) throw new GameError('membre_introuvable');
    this.state.canSort = { ...this.state.canSort, [userId]: value };
    this.save();
  }

  async adminCancelDuel(duelId: string): Promise<void> {
    this.requireAdmin();
    const d = this.duel(duelId);
    if (!ACTIVE_DUEL.includes(d.status)) throw new GameError('etat_invalide');
    Object.assign(d, { status: 'annule', updatedAt: this.now() });
    this.save();
  }

  async adminSetDisplayName(userId: string, name: string): Promise<void> {
    this.requireAdmin();
    if (!userId) throw new GameError('donnees_invalides');
    if (typeof name !== 'string' || !validName(name)) throw new GameError('nom_invalide');
    const m = this.state.members.find((x) => x.id === userId);
    if (!m) throw new GameError('membre_introuvable');
    m.displayName = name.trim();
    this.save();
  }

  /** Comme admin_delete_data dans la base (mêmes vérifications, même ordre, mêmes comptes). */
  async adminDeleteData(r: DeleteRequest): Promise<DeleteResult> {
    this.requireAdmin();
    const scope = r?.scope as string;
    const work = r?.scope === 'oeuvre' ? r.workId : null;
    if (
      !['oeuvre', 'sujet', 'jeux_retires'].includes(scope) ||
      !isUniverse(r.universe) ||
      (scope === 'oeuvre' && (!Number.isInteger(work) || (work ?? 0) <= 0 || universeOf(work ?? 0) !== r.universe)) ||
      (scope === 'jeux_retires' && r.universe !== 'pokemon')
    ) {
      throw new GameError('donnees_invalides');
    }
    const user = r.userId ?? null;
    if (user !== null && !this.state.members.some((m) => m.id === user)) throw new GameError('membre_introuvable');
    const mine = (id: string) => user === null || id === user;
    const matches = (animeId: number) => (scope === 'oeuvre' ? animeId === work : scope === 'sujet' ? universeOf(animeId) === r.universe : isRetiredPokemonWork(animeId));
    const s = this.state;
    const ids = s.claims.filter((c) => mine(c.ownerId) && matches(c.animeId)).map((c) => c.characterId);
    const out: DeleteResult = { tops: 0, personnages: 0, top10: 0, classements: 0, liste: 0, duels: 0 };

    if (scope === 'sujet' && user === null) {
      const kept = s.duels.filter((d) => universeOf(d.challengerCharacter.id) !== r.universe);
      out.duels = s.duels.length - kept.length;
      s.duels = kept;
    } else {
      for (const d of s.duels) {
        if (ACTIVE_DUEL.includes(d.status) && (ids.includes(d.challengerCharacter.id) || ids.includes(d.opponentCharacter.id))) {
          Object.assign(d, { status: 'annule', updatedAt: this.now() });
          out.duels += 1;
        }
      }
    }
    out.personnages = ids.length;
    s.claims = s.claims.filter((c) => !ids.includes(c.characterId));
    const tops = s.tops.filter((t) => !(mine(t.userId) && matches(t.animeId)));
    out.tops = s.tops.length - tops.length;
    s.tops = tops;

    // Top 10 de tous les temps : les personnages supprimés en sortent, les suivants remontent.
    const gone = (characterId: number) => {
      if (scope === 'sujet') return universeOf(characterId) === r.universe;
      if (universeOf(characterId) !== 'pokemon') return ids.includes(characterId);
      const game = decodePokemonClaim(characterId).game;
      return scope === 'oeuvre' ? ids.includes(characterId) || (universeOf(work ?? 0) === 'pokemon' && game === pokemonGameOf(work ?? 0)) : !pokemonGameAllowed(game);
    };
    for (const t of s.topCharacters ?? []) {
      if (!mine(t.userId)) continue;
      const removed = t.entries.filter((e) => gone(e.characterId));
      if (!removed.length) continue;
      out.top10 += removed.length;
      const left = t.entries.filter((e) => !gone(e.characterId));
      for (const u of new Set(left.map((e) => universeOf(e.characterId)))) {
        left.filter((e) => universeOf(e.characterId) === u).sort((a, b) => a.rank - b.rank).forEach((e, i) => (e.rank = i + 1));
      }
      t.entries = left;
    }

    // Tout un sujet : ses listes Top 10 et sa liste vu / lu / joué.
    if (scope === 'sujet') {
      const listOf = (key: RankingKey) => (r.universe === 'anime' ? ['anime', 'manga', 'all'].includes(key) || key.startsWith('genre:') : key === r.universe);
      for (const x of s.rankings) if (mine(x.userId) && listOf(x.key)) out.classements += x.entries.length;
      s.rankings = s.rankings.filter((x) => !(mine(x.userId) && listOf(x.key)));
      const types: string[] = universeTypes(r.universe);
      const library = s.library.filter((e) => !(mine(e.userId) && types.includes(e.type)));
      out.liste = s.library.length - library.length;
      s.library = library;
    }
    this.save();
    return out;
  }

  // ---------- comptes ----------

  async adminListAccounts(): Promise<Account[]> {
    this.requireAdmin();
    return clone(this.accountList());
  }

  /** Mêmes vérifications que la fonction « comptes » (mot de passe non gardé en démo). */
  async adminCreateAccount(p: { email: string; password: string; displayName: string }): Promise<void> {
    this.requireAdmin();
    const email = String(p.email ?? '').trim().toLowerCase();
    if (!validEmail(email)) throw new GameError('email_invalide');
    if (typeof p.password !== 'string' || p.password.length < MIN_PASSWORD) throw new GameError('mdp_trop_court');
    if (typeof p.displayName !== 'string' || !validName(p.displayName)) throw new GameError('nom_invalide');
    const accounts = this.accountList();
    if (accounts.some((a) => a.email === email)) throw new GameError('email_pris');
    const id = `demo-${Date.now().toString(36)}-${Math.floor(this.random() * 1e6).toString(36)}`;
    accounts.push({ id, email, createdAt: new Date().toISOString(), lastSignInAt: null });
    this.state.members.push({ id, displayName: p.displayName.trim(), avatarUrl: null, color: memberColor(id), canSort: false, isAdmin: false, avatarFrame: DEFAULT_FRAME, banner: null, menuImages: {}, theme: null, themeBackground: null, themeLevel: 1 });
    this.save();
  }

  /** Le compte visé par une modification ou une suppression (jamais celui d'un autre administrateur). */
  private targetAccount(me: string, id: string): Account {
    const a = this.accountList().find((x) => x.id === id);
    if (!a) throw new GameError('compte_introuvable');
    if (id !== me && DEMO_MEMBERS.find((d) => d.id === id)?.isAdmin) throw new GameError('compte_admin');
    return a;
  }

  async adminUpdateAccount(id: string, p: { email?: string; password?: string }): Promise<void> {
    const me = this.requireAdmin();
    const email = p.email === undefined ? undefined : String(p.email).trim().toLowerCase();
    if (email === undefined && p.password === undefined) throw new GameError('donnees_invalides');
    if (email !== undefined && !validEmail(email)) throw new GameError('email_invalide');
    if (p.password !== undefined && (typeof p.password !== 'string' || p.password.length < MIN_PASSWORD)) throw new GameError('mdp_trop_court');
    const a = this.targetAccount(me, id);
    if (email !== undefined && this.accountList().some((x) => x.email === email && x.id !== id)) throw new GameError('email_pris');
    if (email !== undefined) a.email = email;
    this.save();
  }

  async adminDeleteAccount(id: string): Promise<void> {
    const me = this.requireAdmin();
    if (id === me) throw new GameError('compte_soi_meme');
    this.targetAccount(me, id);
    // Comme la base : le profil et toutes ses données partent avec le compte.
    const s = this.state;
    s.accounts = this.accountList().filter((a) => a.id !== id);
    s.members = s.members.filter((m) => m.id !== id);
    s.tops = s.tops.filter((t) => t.userId !== id);
    s.claims = s.claims.filter((c) => c.ownerId !== id);
    s.rankings = s.rankings.filter((x) => x.userId !== id);
    s.library = s.library.filter((e) => e.userId !== id);
    s.duels = s.duels.filter((d) => d.challengerId !== id && d.opponentId !== id);
    s.topCharacters = (s.topCharacters ?? []).filter((t) => t.userId !== id);
    if (s.canSort) delete s.canSort[id];
    this.save();
  }

  async testJeux(): Promise<JeuxDiagnostic> {
    if (!String(import.meta.env.VITE_JEUX_API ?? '').trim()) return { ok: false, code: 'demo' };
    try {
      const games = await this.jeux({ op: 'populaires', page: 1 });
      return { ok: true, games: Array.isArray(games) ? games.length : 0 };
    } catch {
      return { ok: false, code: 'injoignable' };
    }
  }

  async exportAll(): Promise<FamilyBackup> {
    const s = clone(this.state);
    return {
      application: 'regle-des-persos',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      tables: { profiles: s.members, anime_tops: s.tops, claims: s.claims, rankings: s.rankings, library: s.library, duels: s.duels, top_characters: s.topCharacters ?? [], settings: [s.settings ?? { gamesSource: 'wikidata' }] },
    };
  }

  // ---------- jeux vidéo ----------

  /** Démo : pas de relais IGDB, sauf pour les tests (VITE_JEUX_API, relais simulé). */
  async jeux(request: JeuxRequest): Promise<unknown> {
    const url = String(import.meta.env.VITE_JEUX_API ?? '').trim();
    if (!url) throw new GameError('jeux_indisponibles');
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
    if (!res.ok) throw new GameError('jeux_igdb');
    return res.json();
  }

  // ---------- Top 10 personnages ----------

  async topCharactersOf(userId: string): Promise<TopCharacter[]> {
    return clone(this.state.topCharacters?.find((t) => t.userId === userId)?.entries ?? []);
  }

  /** Un Top 10 par sujet : remplace seulement celui du sujet donné. */
  async setTopCharacters(characterIds: number[], universe: Universe = 'anime'): Promise<void> {
    const u = this.uid();
    if (!isUniverse(universe) || characterIds.some((id) => universeOf(id) !== universe)) throw new GameError('donnees_invalides');
    if (characterIds.length > 10) throw new GameError('trop_d_elements');
    if (new Set(characterIds).size !== characterIds.length) throw new GameError('doublon');
    const claims = characterIds.map((id) => this.state.claims.find((c) => c.characterId === id && c.ownerId === u));
    if (claims.some((c) => !c)) throw new GameError('pas_proprietaire');
    const entries = (claims as Claim[]).map((c, i) => ({ rank: i + 1, characterId: c.characterId, characterName: c.characterName, characterImage: c.characterImage, animeTitle: c.animeTitle }));
    const others = (this.state.topCharacters?.find((t) => t.userId === u)?.entries ?? []).filter((e) => universeOf(e.characterId) !== universe);
    this.state.topCharacters = [...(this.state.topCharacters ?? []).filter((t) => t.userId !== u), { userId: u, entries: [...others, ...entries] }];
    this.save();
  }

  // ---------- listes Top 10 ----------

  async rankingsOf(userId: string): Promise<Partial<Record<RankingKey, RankingEntry[]>>> {
    const out: Partial<Record<RankingKey, RankingEntry[]>> = {};
    for (const r of this.state.rankings) if (r.userId === userId && r.entries.length) out[r.key] = clone(r.entries);
    return out;
  }

  async setRanking(key: RankingKey, items: MediaRef[]): Promise<void> {
    const u = this.uid();
    if (!rankingKeyValid(key)) throw new GameError('liste_invalide');
    if (items.length > RANKING_SIZE) throw new GameError('trop_d_elements');
    if (items.some((m) => !rankingAccepts(key, m.type))) throw new GameError('type_invalide');
    if (new Set(items.map((m) => m.id)).size !== items.length) throw new GameError('doublon');
    if (items.some((m) => !(m.id > 0) || !validTitle(m.title) || !validImage(m.image))) throw new GameError('donnees_invalides');
    this.state.rankings = this.state.rankings.filter((r) => !(r.userId === u && r.key === key));
    this.state.rankings.push({ userId: u, key, entries: items.map((m, i) => ({ id: m.id, type: m.type, title: m.title, image: m.image, rank: i + 1 })) });
    this.save();
  }

  // ---------- liste vu / lu ----------

  async libraryOf(userId: string): Promise<LibraryEntry[]> {
    return clone(this.state.library.filter((e) => e.userId === userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }

  async saveLibrary(e: LibraryInput): Promise<void> {
    const u = this.uid();
    const scoreOk = e.score === null || (Number.isInteger(e.score) && e.score >= 0 && e.score <= 10);
    const progressOk = e.progress === null || (Number.isInteger(e.progress) && e.progress >= 0 && e.progress <= 100000);
    if (!scoreOk || !progressOk || !validTitle(e.title) || !validImage(e.image)) throw new GameError('donnees_invalides');
    const entry: LibraryEntry = { userId: u, id: e.id, type: e.type, title: e.title, image: e.image, status: e.status, score: e.score, progress: e.progress, updatedAt: this.now() };
    this.state.library = [...this.state.library.filter((x) => !(x.userId === u && x.id === e.id)), entry];
    this.save();
  }

  async removeLibrary(mediaId: number): Promise<void> {
    const u = this.uid();
    this.state.library = this.state.library.filter((x) => !(x.userId === u && x.id === mediaId));
    this.save();
  }

  // ---------- duels ----------

  async listDuels(): Promise<Duel[]> {
    return clone([...this.state.duels].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }

  private duel(id: string): Duel {
    const d = this.state.duels.find((x) => x.id === id);
    if (!d) throw new GameError('duel_introuvable');
    return d;
  }

  async createDuel(p: { opponentId: string; myCharacterId: number; theirCharacterId: number }): Promise<string> {
    const u = this.uid();
    if (p.opponentId === u || !this.state.members.some((m) => m.id === p.opponentId)) throw new GameError('adversaire_invalide');
    const mine = this.state.claims.find((c) => c.characterId === p.myCharacterId);
    if (!mine || mine.ownerId !== u) throw new GameError('pas_proprietaire');
    if (universeOf(p.myCharacterId) !== universeOf(p.theirCharacterId)) throw new GameError('univers_different');
    if ([p.myCharacterId, p.theirCharacterId].some((id) => universeOf(id) === 'pokemon' && isRetiredPokemonWork(pokemonGameWork(decodePokemonClaim(id).game)))) throw new GameError('jeu_retire');
    const theirs = this.state.claims.find((c) => c.characterId === p.theirCharacterId);
    if (!theirs || theirs.ownerId !== p.opponentId) throw new GameError('etat_invalide');
    if (this.locked(mine.characterId) || this.locked(theirs.characterId)) throw new GameError('en_jeu');
    const at = this.now();
    const id = `duel-${Date.now().toString(36)}-${Math.floor(this.random() * 1e9).toString(36)}`;
    this.state.duels.push({
      id,
      challengerId: u,
      opponentId: p.opponentId,
      challengerCharacter: { id: mine.characterId, name: mine.characterName, image: mine.characterImage },
      opponentCharacter: { id: theirs.characterId, name: theirs.characterName, image: theirs.characterImage },
      status: 'propose',
      game: null,
      reportedBy: null,
      reportedWinner: null,
      winnerId: null,
      createdAt: at,
      updatedAt: at,
    });
    this.save();
    return id;
  }

  async respondDuel(id: string, accept: boolean): Promise<void> {
    const u = this.uid();
    const d = this.duel(id);
    if (d.opponentId !== u) throw new GameError('action_interdite');
    if (d.status !== 'propose') throw new GameError('etat_invalide');
    if (!accept) {
      Object.assign(d, { status: 'refuse', updatedAt: this.now() });
    } else {
      const owner = (cid: number) => this.state.claims.find((c) => c.characterId === cid)?.ownerId;
      if (owner(d.challengerCharacter.id) !== d.challengerId || owner(d.opponentCharacter.id) !== d.opponentId) throw new GameError('etat_invalide');
      const game = GAME_IDS[Math.min(GAME_IDS.length - 1, Math.floor(this.random() * GAME_IDS.length))];
      Object.assign(d, { status: 'en_cours', game, updatedAt: this.now() });
    }
    this.save();
  }

  async cancelDuel(id: string): Promise<void> {
    const u = this.uid();
    const d = this.duel(id);
    if (d.challengerId !== u) throw new GameError('action_interdite');
    if (d.status !== 'propose') throw new GameError('etat_invalide');
    Object.assign(d, { status: 'annule', updatedAt: this.now() });
    this.save();
  }

  async reportDuel(id: string, winnerId: string): Promise<void> {
    const u = this.uid();
    const d = this.duel(id);
    if (u !== d.challengerId && u !== d.opponentId) throw new GameError('action_interdite');
    if (d.status !== 'en_cours') throw new GameError('etat_invalide');
    if (winnerId !== d.challengerId && winnerId !== d.opponentId) throw new GameError('gagnant_invalide');
    Object.assign(d, { status: 'a_confirmer', reportedBy: u, reportedWinner: winnerId, updatedAt: this.now() });
    this.save();
  }

  async confirmDuel(id: string, agree: boolean): Promise<void> {
    const u = this.uid();
    const d = this.duel(id);
    if ((u !== d.challengerId && u !== d.opponentId) || u === d.reportedBy) throw new GameError('action_interdite');
    if (d.status !== 'a_confirmer') throw new GameError('etat_invalide');
    if (!agree) {
      Object.assign(d, { status: 'en_cours', reportedBy: null, reportedWinner: null, updatedAt: this.now() });
      this.save();
      return;
    }
    const winner = d.reportedWinner as string;
    const loser = winner === d.challengerId ? d.opponentId : d.challengerId;
    const prizeId = loser === d.challengerId ? d.challengerCharacter.id : d.opponentCharacter.id;
    const prize = this.state.claims.find((c) => c.characterId === prizeId);
    if (!prize || prize.ownerId !== loser) throw new GameError('etat_invalide');
    let top = this.topOf(winner, prize.animeId);
    // Pokémon : le gagnant reçoit le Pokémon dans le même jeu (son équipe est créée au besoin).
    if (!top && universeOf(prize.characterId) === 'pokemon') {
      top = { userId: winner, animeId: prize.animeId, animeTitle: prize.animeTitle, animeImage: prize.animeImage, size: TEAM_SIZE };
      this.state.tops.push(top);
    }
    const rank = top ? this.freeRank(winner, prize.animeId, top.size, prize.characterId) : null;
    Object.assign(prize, { ownerId: winner, rank, acquiredVia: 'duel', acquiredAt: this.now() });
    Object.assign(d, { status: 'termine', winnerId: winner, updatedAt: this.now() });
    this.save();
  }
}
