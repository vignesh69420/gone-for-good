// One small database interface, two drivers: Postgres when DATABASE_URL is set, and PGlite
// (Postgres compiled to run inside Node) when it is not, so the project runs with no account.
import { mkdirSync } from "node:fs";

export type Row = Record<string, unknown>;

export interface Db {
  q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs `fn` in one transaction: everything it writes is kept, or none of it is. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const SCHEMA = `
create table if not exists shops (
  id text primary key,
  seed integer not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists records (
  shop_id text not null,
  system text not null,
  id text not null,
  kind text not null,
  title text not null,
  body text not null,
  version integer not null default 1,
  primary key (shop_id, system, id)
);
create table if not exists sealed (
  shop_id text primary key,
  originals jsonb not null,
  hidden jsonb not null
);
create table if not exists runs (
  id text primary key,
  shop_id text not null,
  status text not null,
  request jsonb not null,
  state jsonb not null default '{}',
  receipt jsonb,
  error text,
  lease_owner text,
  lease_until timestamptz,
  heartbeat_at timestamptz,
  kill_asked boolean not null default false,
  kills integer not null default 0,
  resumes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists events (
  id bigserial primary key,
  run_id text not null,
  at timestamptz not null default now(),
  kind text not null,
  system text,
  text text not null,
  data jsonb not null default '{}'
);
create index if not exists events_run on events (run_id, id);
create table if not exists journal (
  key text primary key,
  run_id text not null,
  epoch_id text not null,
  step_id text not null,
  status text not null,
  record jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists journal_run on journal (run_id, epoch_id);
create table if not exists ops (
  op_key text primary key,
  run_id text not null,
  shop_id text not null,
  system text not null,
  record_id text not null,
  action text not null,
  at timestamptz not null default now()
);
create table if not exists evals (
  batch text not null,
  person text not null,
  unseen boolean not null,
  state text not null,
  agent jsonb,
  script jsonb,
  started_at timestamptz not null default now(),
  primary key (batch, person)
);
create table if not exists spend (
  day date primary key,
  runs integer not null default 0
);
`;

type PgliteLike = {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
};

function overPglite(client: PgliteLike, root?: { transaction: unknown; close(): Promise<void> }): Db {
  return {
    async q<T>(sql: string, params: unknown[] = []) {
      return (await client.query<T>(sql, params)).rows;
    },
    tx<T>(fn: (db: Db) => Promise<T>) {
      if (!root) return fn(overPglite(client));
      const begin = root.transaction as (cb: (tx: PgliteLike) => Promise<T>) => Promise<T>;
      return begin.call(root, (tx) => fn(overPglite(tx)));
    },
    async close() {
      await root?.close();
    },
  };
}

export async function openPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = new PGlite(dir);
  await lite.exec(SCHEMA);
  return overPglite(lite as unknown as PgliteLike, lite as never);
}

export async function openPostgres(url: string): Promise<Db> {
  const { Pool } = (await import("pg")).default;
  const pool = new Pool({ connectionString: url, max: 8, idleTimeoutMillis: 5_000 });
  // A dropped idle connection is replaced on the next query; it must not take the process down.
  pool.on("error", () => {});
  // Two cold starts at once would both try to create the tables. The lock makes the second one wait.
  await pool.query(`select pg_advisory_xact_lock(4417); ${SCHEMA}`);
  return {
    async q<T>(sql: string, params: unknown[] = []) {
      return (await pool.query(sql, params)).rows as T[];
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      const client = await pool.connect();
      const inner: Db = {
        async q<R>(sql: string, params: unknown[] = []) {
          return (await client.query(sql, params)).rows as R[];
        },
        tx: (next) => next(inner),
        close: async () => {},
      };
      try {
        await client.query("begin");
        const out = await fn(inner);
        await client.query("commit");
        return out;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

// Kept on globalThis so a hot reload in development does not open a second copy.
const shared = globalThis as unknown as { __goneDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  shared.__goneDb ??= process.env.DATABASE_URL
    ? openPostgres(process.env.DATABASE_URL)
    : openPglite(process.env.GONE_DATA_DIR ?? ".data/pg");
  return shared.__goneDb;
}
