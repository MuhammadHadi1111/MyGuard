import { bumpVersion, getMeta, setMeta } from './db';
import type { Env } from './types';

/** VirusTotal free plan: 4 lookups per minute. */
export const VT_MAX_PER_MINUTE = 4;
/** VirusTotal free plan: 500 lookups per day. Keep a margin. */
export const VT_DEFAULT_DAILY_CAP = 480;
/** Give up on a hash after this many failed tries (not counting 429s). */
export const VT_MAX_ATTEMPTS = 5;
const VT_RETRY_DELAY_MS = 5 * 60 * 1000;

/**
 * Add APK hashes to the queue. Hashes already in the cache are skipped, so
 * the same hash is never queried twice. One SQL statement for all hashes.
 */
export async function enqueueVtHashes(
  db: D1Database,
  hashes: string[],
  now: number,
): Promise<void> {
  const unique = [...new Set(hashes)];
  if (unique.length === 0) return;
  await db
    .prepare(
      `INSERT OR IGNORE INTO vt_queue (sha256, enqueued_at, attempts, next_attempt_at, status)
       SELECT j.value, ?2, 0, ?2, 'pending'
       FROM json_each(?1) AS j
       WHERE NOT EXISTS (SELECT 1 FROM vt_cache c WHERE c.sha256 = j.value)`,
    )
    .bind(JSON.stringify(unique), now)
    .run();
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Parse a Retry-After header (seconds or HTTP date) into milliseconds. */
export function parseRetryAfter(header: string | null, now: number): number {
  const fallback = 60_000;
  if (!header) return fallback;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const date = Date.parse(header);
  if (!Number.isNaN(date) && date > now) return date - now;
  return fallback;
}

async function retryOrFail(db: D1Database, hash: string, now: number, message: string) {
  const row = await db
    .prepare('SELECT attempts FROM vt_queue WHERE sha256 = ?')
    .bind(hash)
    .first<{ attempts: number }>();
  const attempts = (row?.attempts ?? 0) + 1;
  if (attempts >= VT_MAX_ATTEMPTS) {
    // Stop trying. Store a terminal error so the hash is not queued again.
    await db
      .prepare(
        `INSERT INTO vt_cache (sha256, status, fetched_at, error) VALUES (?, 'error', ?, ?)
         ON CONFLICT(sha256) DO UPDATE SET status = 'error', fetched_at = excluded.fetched_at, error = excluded.error`,
      )
      .bind(hash, now, message)
      .run();
    await db.prepare('DELETE FROM vt_queue WHERE sha256 = ?').bind(hash).run();
    await bumpVersion(db);
  } else {
    await db
      .prepare(
        'UPDATE vt_queue SET attempts = ?, next_attempt_at = ?, last_error = ? WHERE sha256 = ?',
      )
      .bind(attempts, now + VT_RETRY_DELAY_MS * attempts, message, hash)
      .run();
  }
}

export interface VtTickResult {
  requested: number;
  results: number;
  note: string;
}

/**
 * Work the queue. Called once a minute by the cron trigger.
 * Sends hashes only (GET /api/v3/files/{sha256}), never files.
 */
export async function processVtQueue(
  env: Env,
  opts: { fetchImpl?: typeof fetch; now?: number } = {},
): Promise<VtTickResult> {
  const db = env.DB;
  const apiKey = env.VT_API_KEY?.trim();
  if (!apiKey) return { requested: 0, results: 0, note: 'VT_API_KEY is not set' };

  const capRaw = Number(env.VT_DAILY_CAP);
  const dailyCap = Number.isFinite(capRaw) && capRaw > 0 ? Math.floor(capRaw) : VT_DEFAULT_DAILY_CAP;
  const now = opts.now ?? Date.now();
  const doFetch = opts.fetchImpl ?? fetch;

  let requested = 0;
  let results = 0;
  let note = '';

  // Old rate rows are not needed.
  await db.prepare('DELETE FROM vt_requests WHERE ts < ?').bind(now - 2 * 86_400_000).run();

  for (let i = 0; i < VT_MAX_PER_MINUTE; i++) {
    const pauseUntil = Number((await getMeta(db, 'vt_pause_until')) ?? 0);
    if (pauseUntil > now) {
      note = 'paused';
      break;
    }

    const minute = await db
      .prepare('SELECT COUNT(*) AS n FROM vt_requests WHERE ts > ?')
      .bind(now - 60_000)
      .first<{ n: number }>();
    if ((minute?.n ?? 0) >= VT_MAX_PER_MINUTE) {
      note = 'minute limit reached';
      break;
    }

    const dayStart = now - (now % 86_400_000);
    const day = await db
      .prepare('SELECT COUNT(*) AS n FROM vt_requests WHERE ts >= ?')
      .bind(dayStart)
      .first<{ n: number }>();
    if ((day?.n ?? 0) >= dailyCap) {
      note = 'daily limit reached';
      break;
    }

    const next = await db
      .prepare(
        "SELECT sha256 FROM vt_queue WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY enqueued_at ASC, sha256 ASC LIMIT 1",
      )
      .bind(now)
      .first<{ sha256: string }>();
    if (!next) break;
    const hash = next.sha256;

    const cached = await db
      .prepare('SELECT sha256 FROM vt_cache WHERE sha256 = ?')
      .bind(hash)
      .first();
    if (cached) {
      // Never query a cached hash. Drop the queue row.
      await db.prepare('DELETE FROM vt_queue WHERE sha256 = ?').bind(hash).run();
      continue;
    }

    // Reserve a slot in the rate window before the request.
    await db.prepare('INSERT INTO vt_requests (ts) VALUES (?)').bind(now).run();
    requested++;

    let res: Response;
    try {
      res = await doFetch(`https://www.virustotal.com/api/v3/files/${hash}`, {
        headers: { 'x-apikey': apiKey, accept: 'application/json' },
      });
    } catch (err) {
      await retryOrFail(db, hash, now, `Network error: ${String(err).slice(0, 200)}`);
      note = 'network error';
      break;
    }

    if (res.status === 200) {
      let stats: Record<string, unknown> | undefined;
      try {
        const json = (await res.json()) as {
          data?: { attributes?: { last_analysis_stats?: Record<string, unknown> } };
        };
        stats = json?.data?.attributes?.last_analysis_stats;
      } catch {
        stats = undefined;
      }
      if (stats && typeof stats === 'object') {
        const malicious = num(stats.malicious);
        const suspicious = num(stats.suspicious);
        const undetected = num(stats.undetected);
        const harmless = num(stats.harmless);
        const total = malicious + suspicious + undetected + harmless;
        await db
          .prepare(
            `INSERT INTO vt_cache (sha256, status, malicious, suspicious, undetected, harmless, total, fetched_at, error)
             VALUES (?, 'found', ?, ?, ?, ?, ?, ?, NULL)
             ON CONFLICT(sha256) DO UPDATE SET status = 'found', malicious = excluded.malicious,
               suspicious = excluded.suspicious, undetected = excluded.undetected, harmless = excluded.harmless,
               total = excluded.total, fetched_at = excluded.fetched_at, error = NULL`,
          )
          .bind(hash, malicious, suspicious, undetected, harmless, total, now)
          .run();
        await db.prepare('DELETE FROM vt_queue WHERE sha256 = ?').bind(hash).run();
        await bumpVersion(db);
        results++;
      } else {
        await retryOrFail(db, hash, now, 'Unexpected VirusTotal response');
        note = 'unexpected response';
        break;
      }
    } else if (res.status === 404) {
      // VirusTotal has never seen this file. Cache that, so we do not ask again.
      await db
        .prepare(
          `INSERT INTO vt_cache (sha256, status, fetched_at) VALUES (?, 'not_found', ?)
           ON CONFLICT(sha256) DO UPDATE SET status = 'not_found', fetched_at = excluded.fetched_at`,
        )
        .bind(hash, now)
        .run();
      await db.prepare('DELETE FROM vt_queue WHERE sha256 = ?').bind(hash).run();
      await bumpVersion(db);
      results++;
    } else if (res.status === 429) {
      // Too many requests. Pause all lookups, then try this hash again.
      const pauseMs = Math.max(parseRetryAfter(res.headers.get('retry-after'), now), 60_000);
      const until = now + pauseMs;
      await setMeta(db, 'vt_pause_until', String(until));
      await db
        .prepare(
          'UPDATE vt_queue SET attempts = attempts + 1, next_attempt_at = ?, last_error = ? WHERE sha256 = ?',
        )
        .bind(until + 1000, '429 Too Many Requests', hash)
        .run();
      note = 'rate limited (429)';
      break;
    } else if (res.status === 401 || res.status === 403) {
      // Bad or revoked API key. Pause for an hour and record why.
      const until = now + 3_600_000;
      await setMeta(db, 'vt_pause_until', String(until));
      await setMeta(db, 'vt_last_error', `VirusTotal rejected the API key (HTTP ${res.status}).`);
      await db
        .prepare(
          'UPDATE vt_queue SET attempts = attempts + 1, next_attempt_at = ?, last_error = ? WHERE sha256 = ?',
        )
        .bind(until, `HTTP ${res.status}`, hash)
        .run();
      note = 'VirusTotal rejected the API key';
      break;
    } else {
      await retryOrFail(db, hash, now, `HTTP ${res.status}`);
      note = `HTTP ${res.status}`;
      break;
    }
  }

  return { requested, results, note };
}
