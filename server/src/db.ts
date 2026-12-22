import type { D1Database } from '@cloudflare/workers-types';

export async function getMeta(db: D1Database, key: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  return row ? row.value : null;
}

export async function setMeta(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .bind(key, value)
    .run();
}

export async function deleteMeta(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM meta WHERE key = ?').bind(key).run();
}

/**
 * Bump the state version. The web page polls with the last version it saw and
 * gets a full update only when this number changes.
 */
export async function bumpVersion(db: D1Database): Promise<void> {
  await db
    .prepare(
      "INSERT INTO meta (key, value) VALUES ('state_version', '1') ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)",
    )
    .run();
}

export async function getVersion(db: D1Database): Promise<number> {
  const v = await getMeta(db, 'state_version');
  return v ? Number(v) || 0 : 0;
}
