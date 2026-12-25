/** PostgreSQL en mémoire (PGlite) préparé comme Supabase : rôles, schéma auth, auth.uid(), puis supabase/schema.sql. */
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

export interface TestDb {
  pg: PGlite;
  as<T>(sub: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T>;
  rpc<T = unknown>(sub: string | null, fn: string, args: unknown[]): Promise<T>;
  /** `meta` : métadonnées du compte (le pseudo choisi par l'administrateur, comme la fonction « comptes »). */
  addUser(id: string, email: string, meta?: Record<string, unknown>): Promise<void>;
}

/**
 * `upgrade` : d'abord une ancienne version du schéma et des données (`seed`), puis le schéma actuel,
 * comme quand l'administrateur relance supabase/schema.sql sur la base de la famille.
 */
export async function createDb(users: [string, string][], upgrade?: { oldSchema: string; seed: (db: TestDb) => Promise<void> }): Promise<TestDb> {
  const pg = new PGlite();
  await pg.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  const addUser = async (id: string, email: string, meta?: Record<string, unknown>) => {
    await pg.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, meta ? JSON.stringify(meta) : null]);
  };
  for (const [id, email] of users) await addUser(id, email);
  const sql = readFileSync('supabase/schema.sql', 'utf8');
  const as = <T>(sub: string | null, fn: (tx: Transaction) => Promise<T>) =>
    pg.transaction(async (tx) => {
      await tx.exec(`set local role ${sub ? 'authenticated' : 'anon'}`);
      if (sub) await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]);
      return fn(tx);
    });
  const rpc = async <T = unknown>(sub: string | null, fn: string, args: unknown[]) => {
    const params = args.map((_, i) => `$${i + 1}`).join(', ');
    const { rows } = await as(sub, (tx) => tx.query<{ r: T }>(`select public.${fn}(${params}) as r`, args));
    return rows[0].r;
  };
  const db = { pg, as, rpc, addUser };
  if (upgrade) {
    await pg.exec(upgrade.oldSchema);
    await upgrade.seed(db);
  }
  await pg.exec(sql);
  await pg.exec(sql); // le script doit pouvoir être relancé
  return db;
}
