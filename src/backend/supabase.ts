/**
 * Implémentation Supabase : lectures directes (toute la famille peut lire), écritures par les
 * fonctions de supabase/schema.sql (qui appliquent les règles du jeu), sauf la liste vu / lu.
 * La clé utilisée est la clé PUBLIQUE du projet : ce sont les règles RLS qui protègent les données.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { readProfileExtras } from '../domain/profile';
import { GameError, ERROR_MESSAGES, memberColor, SCHEMA_VERSION } from '../domain/rules';
import type { Account, AnimeTop, Claim, DeleteRequest, DeleteResult, Duel, DuelStatus, FamilyBackup, FamilySettings, GameId, JeuxDiagnostic, LibraryEntry, LibraryStatus, Me, MediaType, Member, ProfilePatch, RankingEntry, RankingKey, TopCharacter, TopSize } from '../types';
import type { Backend, LibraryInput } from './types';
import { emitChange } from './events';
import type { JeuxRequest } from '../../supabase/functions/jeux';
import type { Compte, ComptesRequest } from '../../supabase/functions/comptes';
import type { Universe } from '../domain/universe';

type Row = Record<string, unknown>;
type Query = ReturnType<ReturnType<SupabaseClient['from']>['select']>;

const str = (v: unknown) => String(v ?? '');
const num = (v: unknown) => Number(v);
const nullableNum = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function toMember(r: Row): Member {
  const id = str(r.id);
  // can_sort, cadrage, bannière, menu : colonnes ajoutées plus tard ; absentes d'une ancienne base,
  // elles prennent leur valeur par défaut.
  return { id, displayName: str(r.display_name), avatarUrl: (r.avatar_url as string | null) ?? null, color: memberColor(id), canSort: r.can_sort === true, isAdmin: r.is_admin === true, ...readProfileExtras(r) };
}

export function toClaim(r: Row): Claim {
  return {
    characterId: num(r.character_id),
    characterName: str(r.character_name),
    characterImage: str(r.character_image),
    ownerId: str(r.owner_id),
    animeId: num(r.anime_id),
    animeTitle: str(r.anime_title),
    animeImage: str(r.anime_image),
    rank: nullableNum(r.rank),
    acquiredVia: r.acquired_via === 'duel' ? 'duel' : 'choix',
    acquiredAt: str(r.acquired_at),
  };
}

export function toTop(r: Row): AnimeTop {
  return { userId: str(r.user_id), animeId: num(r.anime_id), animeTitle: str(r.anime_title), animeImage: str(r.anime_image), size: num(r.size) as TopSize };
}

export function toLibrary(r: Row): LibraryEntry {
  return {
    userId: str(r.user_id),
    id: num(r.media_id),
    type: str(r.media_type) as MediaType,
    title: str(r.title),
    image: str(r.image),
    status: str(r.status) as LibraryStatus,
    score: nullableNum(r.score),
    progress: nullableNum(r.progress),
    updatedAt: str(r.updated_at),
  };
}

export function toDuel(r: Row): Duel {
  return {
    id: str(r.id),
    challengerId: str(r.challenger_id),
    opponentId: str(r.opponent_id),
    challengerCharacter: { id: num(r.challenger_character_id), name: str(r.challenger_character_name), image: str(r.challenger_character_image) },
    opponentCharacter: { id: num(r.opponent_character_id), name: str(r.opponent_character_name), image: str(r.opponent_character_image) },
    status: str(r.status) as DuelStatus,
    game: (r.game as GameId | null) ?? null,
    reportedBy: (r.reported_by as string | null) ?? null,
    reportedWinner: (r.reported_winner as string | null) ?? null,
    winnerId: (r.winner_id as string | null) ?? null,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

export function groupRankings(rows: Row[]): Partial<Record<RankingKey, RankingEntry[]>> {
  const out: Partial<Record<RankingKey, RankingEntry[]>> = {};
  for (const r of rows) {
    const key = str(r.list_key) as RankingKey;
    (out[key] ??= []).push({ id: num(r.media_id), type: str(r.media_type) as MediaType, title: str(r.title), image: str(r.image), rank: num(r.rank) });
  }
  for (const list of Object.values(out)) list?.sort((a, b) => a.rank - b.rank);
  return out;
}

/** Erreur de la base → GameError (code connu) ou Error. */
function fail(error: { message?: string; code?: string } | null): never {
  const msg = (error?.message ?? '').trim();
  if (ERROR_MESSAGES[msg]) throw new GameError(msg);
  // Fonction ou table absente : la base n'a pas reçu la dernière version de schema.sql.
  if (['PGRST202', 'PGRST204', 'PGRST205', '42883', '42P01', '42703'].includes(error?.code ?? '')) throw new GameError('base_a_mettre_a_jour');
  throw new Error(msg || 'erreur');
}

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  private readonly client: SupabaseClient;
  private userId: string | null = null;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  private async me(): Promise<string> {
    if (this.userId) return this.userId;
    const user = await this.currentUser();
    if (!user) throw new GameError('non_connecte');
    return user.id;
  }

  private async rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) fail(error);
    emitChange();
    return data;
  }

  private async select(table: string, build: (q: Query) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<Row[]> {
    const { data, error } = await build(this.client.from(table).select('*'));
    if (error) fail(error);
    return (data ?? []) as Row[];
  }

  // ---------- session ----------

  async currentUser(): Promise<Me | null> {
    const { data } = await this.client.auth.getSession();
    const u = data.session?.user;
    this.userId = u?.id ?? null;
    return u ? { id: u.id, email: u.email ?? '' } : null;
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    this.userId = null;
    await this.client.auth.signOut({ scope: 'local' });
  }

  async changePassword(password: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw error;
  }

  onAuthChange(cb: () => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') this.userId = null;
      // Seules la connexion et la déconnexion changent l'écran. INITIAL_SESSION (envoyé à chaque
      // abonnement) et TOKEN_REFRESHED (toutes les heures) sont ignorés.
      if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
      // Pas d'appel à Supabase dans ce rappel (recommandation de la bibliothèque).
      setTimeout(cb, 0);
    });
    return () => data.subscription.unsubscribe();
  }

  // ---------- membres ----------

  async listMembers(): Promise<Member[]> {
    const rows = await this.select('profiles', (q) => q.order('display_name'));
    return rows.map(toMember);
  }

  async updateProfile(p: ProfilePatch): Promise<void> {
    const id = await this.me();
    const row: Row = {};
    if (p.displayName !== undefined) row.display_name = p.displayName.trim();
    if (p.avatarUrl !== undefined) row.avatar_url = p.avatarUrl;
    if (p.avatarFrame) Object.assign(row, { avatar_x: p.avatarFrame.x, avatar_y: p.avatarFrame.y, avatar_zoom: p.avatarFrame.zoom });
    if (p.banner !== undefined) Object.assign(row, p.banner ? { banner_url: p.banner.url, banner_y: p.banner.y } : { banner_url: null });
    if (p.menuImages !== undefined) row.menu_images = Object.keys(p.menuImages).length ? p.menuImages : null;
    if (p.theme !== undefined) row.theme_url = p.theme;
    if (p.themeBackground !== undefined) row.theme_bg_url = p.themeBackground;
    if (p.themeLevel !== undefined) row.theme_level = p.themeLevel;
    const { error } = await this.client.from('profiles').update(row).eq('id', id);
    // Contrainte refusée : le pseudo (le plus courant), sinon une image ou un cadrage.
    if (error) fail({ code: error.code, message: /display_name/.test(error.message) ? 'nom_invalide' : /check/.test(error.message) ? 'profil_invalide' : error.message });
    emitChange();
  }

  // ---------- personnages ----------

  async claimsForAnime(animeId: number): Promise<Claim[]> {
    return (await this.select('claims', (q) => q.eq('anime_id', animeId))).map(toClaim);
  }

  async claimsForCharacters(ids: number[]): Promise<Claim[]> {
    if (!ids.length) return [];
    const out: Claim[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      out.push(...(await this.select('claims', (q) => q.in('character_id', chunk))).map(toClaim));
    }
    return out;
  }

  async claimsOf(userId: string): Promise<Claim[]> {
    return (await this.select('claims', (q) => q.eq('owner_id', userId).order('anime_title').order('rank'))).map(toClaim);
  }

  async recentClaims(limit: number): Promise<Claim[]> {
    return (await this.select('claims', (q) => q.order('acquired_at', { ascending: false }).limit(limit))).map(toClaim);
  }

  async topsOf(userId: string): Promise<AnimeTop[]> {
    return (await this.select('anime_tops', (q) => q.eq('user_id', userId).order('updated_at', { ascending: false }))).map(toTop);
  }

  async setTopSize(anime: { id: number; title: string; image: string }, size: TopSize): Promise<void> {
    await this.rpc('set_top_size', { p_anime_id: anime.id, p_anime_title: anime.title, p_anime_image: anime.image, p_size: size });
  }

  async claimCharacter(anime: { id: number; title: string; image: string }, c: { id: number; name: string; image: string }, rank: number | null): Promise<void> {
    await this.rpc('claim_character', {
      p_anime_id: anime.id,
      p_anime_title: anime.title,
      p_anime_image: anime.image,
      p_character_id: c.id,
      p_character_name: c.name,
      p_character_image: c.image,
      p_rank: rank,
    });
  }

  async releaseCharacter(characterId: number): Promise<void> {
    await this.rpc('release_character', { p_character_id: characterId });
  }

  async moveCharacter(characterId: number, rank: number | null): Promise<void> {
    await this.rpc('move_character', { p_character_id: characterId, p_rank: rank });
  }

  // ---------- Top 10 personnages ----------

  async topCharactersOf(userId: string): Promise<TopCharacter[]> {
    const rows = await this.select('top_characters', (q) => q.eq('user_id', userId).order('rank'));
    return rows.map((r) => ({ rank: num(r.rank), characterId: num(r.character_id), characterName: str(r.character_name), characterImage: str(r.character_image), animeTitle: str(r.anime_title) }));
  }

  async setTopCharacters(characterIds: number[], universe: Universe = 'anime'): Promise<void> {
    // Anime : sans p_universe, pour rester compatible avec une base pas encore mise à jour.
    await this.rpc('set_top_characters', universe === 'anime' ? { p_ids: characterIds } : { p_ids: characterIds, p_universe: universe });
  }

  /** Compare la version de la base (`schema_version`, absente avant la version 2) à celle du site. */
  async schemaOutdated(): Promise<boolean> {
    const { data, error } = await this.client.rpc('schema_version');
    if (error) return ['PGRST202', '42883'].includes(error.code ?? '');
    return typeof data === 'number' && data < SCHEMA_VERSION;
  }

  // ---------- réglages et administration ----------

  async settings(): Promise<FamilySettings | null> {
    const { data, error } = await this.client.from('settings').select('games_source').maybeSingle();
    if (error || !data) return null;
    return { gamesSource: (data as Row).games_source === 'igdb' ? 'igdb' : 'wikidata' };
  }

  async setGamesSource(source: FamilySettings['gamesSource']): Promise<void> {
    await this.rpc('set_games_source', { p_source: source });
  }

  async adminSetCanSort(userId: string, value: boolean): Promise<void> {
    await this.rpc('admin_set_can_sort', { p_user: userId, p_value: value });
  }

  async adminCancelDuel(duelId: string): Promise<void> {
    await this.rpc('admin_cancel_duel', { p_duel: duelId });
  }

  async testJeux(): Promise<JeuxDiagnostic> {
    const { data, error } = await this.client.functions.invoke('jeux', { body: { op: 'populaires', page: 1 } });
    if (!error) return { ok: true, games: Array.isArray(data) ? data.length : 0 };
    const context = (error as { context?: Response }).context;
    const status = context?.status;
    let code = '';
    try {
      code = String(((await context?.json()) as { error?: unknown } | undefined)?.error ?? '');
    } catch {
      /* réponse sans corps JSON */
    }
    if (status === 404) return { ok: false, code: 'absente' };
    if (status === 503) return { ok: false, code: 'secrets' };
    // 401 du relais lui-même : la session n'a pas été reconnue ; 401 de Supabase : « Verify JWT » activé.
    if (status === 401) return { ok: false, code: code === 'non_membre' ? 'session' : 'refus_supabase' };
    if (code === 'twitch_refuse') return { ok: false, code: 'twitch' };
    if (status === undefined) return { ok: false, code: 'injoignable' };
    return { ok: false, code: 'igdb' };
  }

  async exportAll(): Promise<FamilyBackup> {
    const tables: Record<string, unknown[]> = {};
    for (const t of ['profiles', 'anime_tops', 'claims', 'rankings', 'library', 'duels', 'top_characters', 'settings']) {
      // Par paquets de 1 000 (limite d'une réponse de Supabase).
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await this.client.from(t).select('*').range(from, from + 999);
        if (error) fail(error);
        rows.push(...((data ?? []) as unknown[]));
        if (!data || data.length < 1000) break;
      }
      tables[t] = rows;
    }
    return { application: 'regle-des-persos', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables };
  }

  async adminSetDisplayName(userId: string, name: string): Promise<void> {
    await this.rpc('admin_set_display_name', { p_user: userId, p_name: name });
  }

  async adminDeleteData(r: DeleteRequest): Promise<DeleteResult> {
    const data = (await this.rpc('admin_delete_data', { p_scope: r.scope, p_universe: r.universe, p_work: r.scope === 'oeuvre' ? r.workId : null, p_user: r.userId ?? null })) as Partial<DeleteResult> | null;
    const n = (v: unknown) => (typeof v === 'number' ? v : 0);
    return { tops: n(data?.tops), personnages: n(data?.personnages), top10: n(data?.top10), classements: n(data?.classements), liste: n(data?.liste), duels: n(data?.duels) };
  }

  // ---------- comptes (fonction « comptes ») ----------

  /** Appel de la fonction « comptes » ; ses refus deviennent des GameError (messages du site). */
  private async comptes(body: ComptesRequest): Promise<unknown> {
    const { data, error } = await this.client.functions.invoke('comptes', { body });
    if (!error) {
      if (body.op !== 'liste') emitChange();
      return data;
    }
    const context = (error as { context?: Response }).context;
    const status = context?.status;
    let code = '';
    try {
      code = String(((await context?.json()) as { error?: unknown } | undefined)?.error ?? '');
    } catch {
      /* réponse sans corps JSON */
    }
    if (code === 'requete_invalide') throw new GameError('donnees_invalides');
    if (code && ERROR_MESSAGES[code]) throw new GameError(code);
    // Sans code de la fonction : Supabase a répondu à sa place (fonction absente, « Verify JWT » activé).
    if (status === 404) throw new GameError('comptes_a_installer');
    if (status === 401) throw new GameError('comptes_refuse');
    if (status === undefined) throw new GameError('comptes_injoignable');
    throw new GameError('comptes_indisponible');
  }

  async adminListAccounts(): Promise<Account[]> {
    const data = (await this.comptes({ op: 'liste' })) as { comptes?: Compte[] } | null;
    return (data?.comptes ?? []).map((c) => ({ id: c.id, email: c.email, createdAt: c.createdAt, lastSignInAt: c.lastSignInAt }));
  }

  async adminCreateAccount(p: { email: string; password: string; displayName: string }): Promise<void> {
    await this.comptes({ op: 'creer', email: p.email, password: p.password, pseudo: p.displayName });
  }

  async adminUpdateAccount(id: string, p: { email?: string; password?: string }): Promise<void> {
    await this.comptes({ op: 'modifier', id, ...p });
  }

  async adminDeleteAccount(id: string): Promise<void> {
    await this.comptes({ op: 'supprimer', id });
  }

  // ---------- jeux vidéo (relais IGDB) ----------

  async jeux(request: JeuxRequest): Promise<unknown> {
    const { data, error } = await this.client.functions.invoke('jeux', { body: request });
    if (!error) return data;
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 401) throw new GameError('jeux_refuse');
    // Fonction absente (404) ou clé IGDB pas encore renseignée (503).
    if (status === 404 || status === 503) throw new GameError('jeux_a_installer');
    if (status === undefined) throw new GameError('jeux_injoignable');
    throw new GameError('jeux_igdb');
  }

  // ---------- listes Top 10 ----------

  async rankingsOf(userId: string): Promise<Partial<Record<RankingKey, RankingEntry[]>>> {
    return groupRankings(await this.select('rankings', (q) => q.eq('user_id', userId).order('rank')));
  }

  async setRanking(key: RankingKey, items: { id: number; type: MediaType; title: string; image: string }[]): Promise<void> {
    await this.rpc('set_ranking', { p_key: key, p_items: items.map(({ id, type, title, image }) => ({ id, type, title, image })) });
  }

  // ---------- liste vu / lu ----------

  async libraryOf(userId: string): Promise<LibraryEntry[]> {
    return (await this.select('library', (q) => q.eq('user_id', userId).order('updated_at', { ascending: false }))).map(toLibrary);
  }

  async saveLibrary(e: LibraryInput): Promise<void> {
    const id = await this.me();
    const { error } = await this.client.from('library').upsert(
      { user_id: id, media_id: e.id, media_type: e.type, title: e.title, image: e.image, status: e.status, score: e.score, progress: e.progress, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,media_id' },
    );
    if (error) fail({ message: /check/.test(error.message) ? 'donnees_invalides' : error.message });
    emitChange();
  }

  async removeLibrary(mediaId: number): Promise<void> {
    const id = await this.me();
    const { error } = await this.client.from('library').delete().eq('user_id', id).eq('media_id', mediaId);
    if (error) fail(error);
    emitChange();
  }

  // ---------- duels ----------

  async listDuels(): Promise<Duel[]> {
    return (await this.select('duels', (q) => q.order('updated_at', { ascending: false }).limit(200))).map(toDuel);
  }

  async createDuel(p: { opponentId: string; myCharacterId: number; theirCharacterId: number }): Promise<string> {
    return String(await this.rpc('create_duel', { p_opponent: p.opponentId, p_my_character: p.myCharacterId, p_their_character: p.theirCharacterId }));
  }

  async respondDuel(id: string, accept: boolean): Promise<void> {
    await this.rpc('respond_duel', { p_duel: id, p_accept: accept });
  }

  async cancelDuel(id: string): Promise<void> {
    await this.rpc('cancel_duel', { p_duel: id });
  }

  async reportDuel(id: string, winnerId: string): Promise<void> {
    await this.rpc('report_duel', { p_duel: id, p_winner: winnerId });
  }

  async confirmDuel(id: string, agree: boolean): Promise<void> {
    await this.rpc('confirm_duel', { p_duel: id, p_agree: agree });
  }
}
