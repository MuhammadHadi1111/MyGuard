import { describe, expect, it } from 'vitest';
import { makeDb } from './d1';
import type { Env } from '../src/types';
import { enqueueVtHashes, processVtQueue, parseRetryAfter } from '../src/virustotal';

const H = (c: string) => c.repeat(64);

function vtResponse(malicious: number, harmless: number) {
  return new Response(
    JSON.stringify({
      data: {
        attributes: {
          last_analysis_stats: { malicious, suspicious: 0, undetected: 0, harmless },
        },
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

describe('VirusTotal queue', () => {
  it('caches results and never queries the same hash twice', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1, VT_API_KEY: 'k' };
    const now = Date.parse('2026-12-22T10:00:00Z');
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return vtResponse(2, 68);
    }) as typeof fetch;

    await enqueueVtHashes(d1, [H('a')], now);
    const r1 = await processVtQueue(env, { fetchImpl, now });
    expect(r1.requested).toBe(1);
    expect(r1.results).toBe(1);
    expect(calls[0]).toBe(`https://www.virustotal.com/api/v3/files/${H('a')}`);

    const cache = await d1.prepare('SELECT * FROM vt_cache WHERE sha256 = ?').bind(H('a')).first<Record<string, unknown>>();
    expect(cache?.status).toBe('found');
    expect(cache?.malicious).toBe(2);
    expect(cache?.total).toBe(70);
    const left = await d1.prepare('SELECT COUNT(*) AS n FROM vt_queue').first<{ n: number }>();
    expect(left?.n).toBe(0);

    // Enqueue the same hash again: it must be skipped because it is cached.
    await enqueueVtHashes(d1, [H('a')], now + 61_000);
    const r2 = await processVtQueue(env, { fetchImpl, now: now + 61_000 });
    expect(r2.requested).toBe(0);
    expect(calls.length).toBe(1);
  });

  it('does 4 lookups per minute at most', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1, VT_API_KEY: 'k' };
    const now = Date.parse('2026-12-22T10:00:00Z');
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return vtResponse(0, 70);
    }) as typeof fetch;

    await enqueueVtHashes(d1, ['a', 'b', 'c', 'd', 'e', 'f'].map(H), now);
    const r1 = await processVtQueue(env, { fetchImpl, now });
    expect(r1.requested).toBe(4);
    expect(calls).toBe(4);

    const r2 = await processVtQueue(env, { fetchImpl, now: now + 30_000 });
    expect(r2.requested).toBe(0);
    expect(r2.note).toContain('minute limit');

    const r3 = await processVtQueue(env, { fetchImpl, now: now + 61_000 });
    expect(r3.requested).toBe(2);
    expect(calls).toBe(6);

    const left = await d1.prepare('SELECT COUNT(*) AS n FROM vt_queue').first<{ n: number }>();
    expect(left?.n).toBe(0);
  });

  it('handles 429 with Retry-After and retries later', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1, VT_API_KEY: 'k' };
    const now = Date.parse('2026-12-22T10:00:00Z');
    let mode: 'limit' | 'ok' = 'limit';
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      if (mode === 'limit') {
        return new Response('{}', { status: 429, headers: { 'retry-after': '90' } });
      }
      return vtResponse(0, 70);
    }) as typeof fetch;

    await enqueueVtHashes(d1, [H('a'), H('b')], now);
    const r1 = await processVtQueue(env, { fetchImpl, now });
    expect(r1.requested).toBe(1);
    expect(r1.note).toContain('429');
    expect(calls).toBe(1);

    const pause = await d1.prepare("SELECT value FROM meta WHERE key = 'vt_pause_until'").first<{ value: string }>();
    expect(Number(pause?.value)).toBe(now + 90_000);
    const left = await d1.prepare('SELECT COUNT(*) AS n FROM vt_queue').first<{ n: number }>();
    expect(left?.n).toBe(2);

    // Still inside the pause window: no request is sent.
    const r2 = await processVtQueue(env, { fetchImpl, now: now + 60_000 });
    expect(r2.requested).toBe(0);
    expect(calls).toBe(1);

    // After the pause, the same hash is retried and succeeds.
    mode = 'ok';
    const r3 = await processVtQueue(env, { fetchImpl, now: now + 92_000 });
    expect(r3.requested).toBe(2);
    expect(r3.results).toBe(2);
    const done = await d1.prepare('SELECT COUNT(*) AS n FROM vt_cache').first<{ n: number }>();
    expect(done?.n).toBe(2);
  });

  it('caches 404 as not_found', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1, VT_API_KEY: 'k' };
    const now = Date.parse('2026-12-22T10:00:00Z');
    const fetchImpl = (async () => new Response('{"error":{}}', { status: 404 })) as typeof fetch;
    await enqueueVtHashes(d1, [H('c')], now);
    const r = await processVtQueue(env, { fetchImpl, now });
    expect(r.results).toBe(1);
    const row = await d1.prepare('SELECT status FROM vt_cache WHERE sha256 = ?').bind(H('c')).first<{ status: string }>();
    expect(row?.status).toBe('not_found');
  });

  it('stops on a bad API key and records the reason', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1, VT_API_KEY: 'bad' };
    const now = Date.parse('2026-12-22T10:00:00Z');
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response('{}', { status: 401 });
    }) as typeof fetch;
    await enqueueVtHashes(d1, [H('a')], now);
    const r = await processVtQueue(env, { fetchImpl, now });
    expect(r.requested).toBe(1);
    expect(r.note).toContain('API key');
    const err = await d1.prepare("SELECT value FROM meta WHERE key = 'vt_last_error'").first<{ value: string }>();
    expect(err?.value).toContain('rejected the API key');
    const r2 = await processVtQueue(env, { fetchImpl, now: now + 1000 });
    expect(r2.requested).toBe(0);
    expect(calls).toBe(1);
  });

  it('does nothing without a VirusTotal key', async () => {
    const { d1 } = makeDb();
    const env: Env = { DB: d1 };
    await enqueueVtHashes(d1, [H('a')], Date.now());
    const r = await processVtQueue(env);
    expect(r.requested).toBe(0);
    expect(r.note).toContain('not set');
  });

  it('parses Retry-After seconds and dates', () => {
    expect(parseRetryAfter('30', 0)).toBe(30_000);
    expect(parseRetryAfter(null, 0)).toBe(60_000);
    expect(parseRetryAfter('garbage', 0)).toBe(60_000);
    expect(parseRetryAfter(new Date(70_000).toUTCString(), 10_000)).toBe(60_000);
  });
});
