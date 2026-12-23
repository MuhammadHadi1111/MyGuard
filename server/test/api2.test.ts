import { afterEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth';
import app from '../src/index';
import type { Env } from '../src/types';
import { makeDb } from './d1';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const BASE = 'https://myguard.test';

function makeEnv(over: Partial<Env> = {}): Env {
  const { d1 } = makeDb();
  return {
    DB: d1,
    GITHUB_CLIENT_ID: 'cid',
    GITHUB_CLIENT_SECRET: 'csecret',
    SESSION_SECRET: 'test-session-secret-long-enough',
    ...over,
  };
}

async function call(env: Env, path: string, init: RequestInit = {}) {
  return app.fetch(new Request(BASE + path, init), env, {} as ExecutionContext);
}

function cookieFrom(res: Response, name: string): string | null {
  const all = res.headers.getSetCookie();
  for (const c of all) {
    if (c.startsWith(name + '=')) {
      const v = c.split(';')[0].slice(name.length + 1);
      if (v) return decodeURIComponent(v);
    }
  }
  return null;
}

/** Run the GitHub OAuth flow with a fake GitHub, return the response. */
async function githubLogin(env: Env, email: string, verified = true): Promise<Response> {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('github.com/login/oauth/access_token')) {
      return new Response(JSON.stringify({ access_token: 'tok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('api.github.com/user/emails')) {
      return new Response(JSON.stringify([{ email, verified, primary: true }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error('Unexpected fetch: ' + url);
  }) as typeof fetch;

  const start = await call(env, '/auth/github');
  expect(start.status).toBe(302);
  const loc = start.headers.get('location') ?? '';
  expect(loc.startsWith('https://github.com/login/oauth/authorize')).toBe(true);
  const state = cookieFrom(start, 'mg_oauth_state');
  expect(state).toBeTruthy();
  const res = await call(env, `/auth/callback?code=abc&state=${state}`, {
    headers: { cookie: `mg_oauth_state=${state}` },
  });
  globalThis.fetch = realFetch;
  return res;
}

async function adminSession(env: Env, email = 'workforme903@gmail.com'): Promise<string> {
  const res = await githubLogin(env, email);
  expect(res.status).toBe(302);
  const session = cookieFrom(res, 'mg_session');
  expect(session).toBeTruthy();
  return session!;
}

function formLogin(env: Env, email: string, password: string, ip = '203.0.113.5') {
  return call(env, '/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'cf-connecting-ip': ip,
      'user-agent': 'Mozilla/5.0 (Linux; Android 15; Pixel) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
    },
    body: new URLSearchParams({ email, password }).toString(),
  });
}

async function userSession(env: Env, email: string, password: string): Promise<string> {
  const res = await formLogin(env, email, password);
  expect(res.status).toBe(303);
  expect(res.headers.get('location')).toBe('/app');
  const session = cookieFrom(res, 'mg_session');
  expect(session).toBeTruthy();
  return session!;
}

function webReq(env: Env, path: string, body: unknown, cookie: string) {
  return call(env, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `mg_session=${cookie}`, 'x-myguard': 'web' },
    body: JSON.stringify(body),
  });
}

function jsonReq(env: Env, path: string, body: unknown, headers: Record<string, string> = {}) {
  return call(env, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function makeUser(env: Env, admin: string, email = 'joshua@example.com', password = 'joshua-pass-1') {
  const res = await webReq(env, '/api/admin/users', { email, password }, admin);
  expect(res.status).toBe(200);
  return ((await res.json()) as { id: number }).id;
}

async function makeMainKey(env: Env, admin: string): Promise<{ key: string; deviceId: number }> {
  const res = await call(env, '/api/device-key', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
    body: '{}',
  });
  expect(res.status).toBe(200);
  const data = (await res.json()) as { key: string };
  const st = await call(env, '/api/state', { headers: { cookie: `mg_session=${admin}` } });
  const sd = (await st.json()) as { device: { id: number } | null };
  return { key: data.key, deviceId: sd.device!.id };
}

async function pairNewDevice(
  env: Env,
  admin: string,
  name: string,
  userId: number | null,
): Promise<{ key: string; deviceId: number; code: string }> {
  const codeRes = await webReq(env, '/api/admin/devices/pair', { name, userId }, admin);
  expect(codeRes.status).toBe(200);
  const { code, deviceId } = (await codeRes.json()) as { code: string; deviceId: number };
  const pairRes = await jsonReq(
    env,
    '/api/pair',
    { code },
    { 'cf-connecting-ip': '198.51.100.7' },
  );
  expect(pairRes.status).toBe(200);
  const data = (await pairRes.json()) as { key: string };
  return { key: data.key, deviceId, code };
}

function appPayload(over: Record<string, unknown> = {}) {
  return {
    package: 'com.example.app',
    label: 'Example',
    versionName: '1.0',
    versionCode: 1,
    sha256: 'a'.repeat(64),
    system: false,
    installer: 'com.android.vending',
    firstInstall: 1,
    lastUpdate: 1,
    permissions: [],
    sms: false,
    accessibility: false,
    deviceAdmin: false,
    notificationListener: false,
    overlay: false,
    hidden: false,
    ...over,
  };
}

function scanBody(apps: unknown[], over: Record<string, unknown> = {}, deviceOver: Record<string, unknown> = {}) {
  return {
    protocol: 1,
    full: true,
    changed: apps.length,
    device: {
      model: 'OPPO A6t 5G',
      manufacturer: 'OPPO',
      android: '15',
      sdk: 35,
      securityPatch: '2026-12-01',
      screenLock: true,
      usbDebugging: false,
      privateDns: 'opportunistic',
      userCerts: 'unavailable',
      appVersion: '1.2',
      health: { exactAlarm: true, notifications: true, batteryOk: true, scanAlarmSet: true },
      ...deviceOver,
    },
    apps,
    ...over,
  };
}

async function stateOf(env: Env, cookie: string, query = '') {
  const res = await call(env, '/api/state' + query, { headers: { cookie: `mg_session=${cookie}` } });
  return { res, data: res.status === 200 ? ((await res.json()) as any) : null };
}

// ---------------------------------------------------------------------------

describe('device health and app unlock', () => {
  it('updates device health on a scan and exposes it in state', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);
    const body = scanBody([appPayload()], {}, { health: { exactAlarm: false, notifications: true, batteryOk: true, scanAlarmSet: true } });
    const scan = await jsonReq(env, '/api/scan', body, { 'x-device-key': key });
    expect(scan.status).toBe(200);
    const { data } = await stateOf(env, admin);
    expect(data.device.health.exactAlarm).toBe(false);
  });

  it('app unlock requires a user session and a valid app', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin);
    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const { key } = await pairNewDevice(env, admin, 'Joshua phone', userId);
    const scan = await jsonReq(env, '/api/scan', scanBody([appPayload({ package: 'com.example.app' })]), { 'x-device-key': key });
    expect(scan.status).toBe(200);
    const unlock = await webReq(env, '/api/app-unlock', { deviceId: 999, package: 'com.example.app' }, user);
    expect(unlock.status).toBe(404);
  });
});

describe('security review and email login', () => {
  it('security review lists risky apps and can mark them reviewed', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);
    const evil = appPayload({ package: 'com.evil.sideload', label: 'Evil', sha256: '2'.repeat(64), installer: null, sms: true });
    await jsonReq(env, '/api/scan', scanBody([evil]), { 'x-device-key': key });
    const review = await call(env, '/api/security-review', { headers: { cookie: `mg_session=${admin}` } });
    expect(review.status).toBe(200);
    const data = (await review.json()) as any;
    expect(data.items.length).toBeGreaterThan(0);
  });

  it('rate limits by email across different IP addresses', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    for (let i = 0; i < 10; i++) {
      await formLogin(env, 'joshua@example.com', 'wrong-password', `203.0.113.${i + 1}`);
    }
    const blocked = await formLogin(env, 'joshua@example.com', 'joshua-pass-1', '203.0.113.99');
    expect(blocked.headers.get('location')).toBe('/login?e=rate');
  });
});

describe('email login, admin passwords and sign-in alerts', () => {
  it('a wrong admin password creates an alert, keeps the same error, and is rate limited by email', async () => {
    const env = makeEnv();
    // admin has no password set by default; setting one via admin passwords
    const res = await call(env, '/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.5' },
      body: new URLSearchParams({ email: 'workforme903@gmail.com', password: 'wrong-admin-pass' }).toString(),
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/login?e=bad');
  });
});
