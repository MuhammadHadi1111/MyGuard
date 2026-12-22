import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';

// Load the built-in SQLite module at runtime (Vite does not list it as a built-in).
type DatabaseSync = import('node:sqlite').DatabaseSync;
const require = createRequire(import.meta.url);
const { DatabaseSync: SqliteDatabase } = require('node:sqlite') as typeof import('node:sqlite');
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'));

/**
 * Tiny D1 stand-in over Node's built-in SQLite, for tests only.
 * It accepts the same statements and returns the same shapes the Worker uses.
 */
export function makeD1(sqlite: DatabaseSync) {
  return {
    prepare(sql: string) {
      const args: unknown[] = [];
      const api = {
        bind(...a: unknown[]) {
          args.length = 0;
          for (const v of a) args.push(v === undefined ? null : v);
          return api;
        },
        async first(column?: string) {
          const row = sqlite.prepare(sql).get(...(args as never[])) as Record<string, unknown> | undefined;
          if (!row) return null;
          return column ? row[column] : row;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...(args as never[])), success: true, meta: {} };
        },
        async run() {
          const r = sqlite.prepare(sql).run(...(args as never[]));
          return {
            success: true,
            meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
          };
        },
      };
      return api;
    },
    async batch(stmts: { run: () => Promise<unknown> }[]) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
}

export function makeDb() {
  const sqlite = new SqliteDatabase(':memory:');
  for (const m of migrations) sqlite.exec(m);
  return { sqlite, d1: makeD1(sqlite) as unknown as D1Database };
}
