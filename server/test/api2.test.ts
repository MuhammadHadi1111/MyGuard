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

describe('app verdicts and risk', () => {
  it('classifies apps and returns trust state to the phone', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);
    const apps = [
      appPayload({ package: 'com.bank', label: 'Bank', sha256: 'a'.repeat(64), permissions: ['android.permission.SMS'] }),
      appPayload({ package: 'com.sid', label: 'Sid', sha256: 'b'.repeat(64), installer: null, sms: true }),
    ];
    await jsonReq(env, '/api/scan', scanBody(apps), { 'x-device-key': key });
    const verdicts = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })).json()) as any;
    expect(verdicts.account.email).toBe('muhammadfha86@gmail.com');
    expect(verdicts.alerts.map((a: any) => a.package)).toContain('com.sid');
  });

  it('trust a package and it moves out of danger', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);
    const apps = [
      appPayload({ package: 'com.evil', label: 'Evil', sha256: 'a'.repeat(64), installer: null, sms: true }),
    ];
    await jsonReq(env, '/api/scan', scanBody(apps), { 'x-device-key': key });
    const t = await webReq(env, '/api/trust', { deviceId, package: 'com.evil', trusted: true }, admin);
    expect(t.status).toBe(200);
    const verdicts = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })).json()) as any;
    expect(verdicts.alerts).toEqual([]);
  });


});

describe('admin screens: users, devices, overview', () => {
  it('lists devices and users, creates and disables users, and rotates keys', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin, 'joshua@example.com', 'joshua-pass-1');
    const main = await makeMainKey(env, admin);
    const paired = await pairNewDevice(env, admin, 'Joshua phone', userId);

    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.users.length).toBe(3);
    expect(overview.devices.length).toBe(2);
    expect(overview.devices.find((d: any) => d.id === main.deviceId).isMain).toBe(true);
    expect(overview.devices.find((d: any) => d.id === paired.deviceId).userId).toBe(userId);
    expect(overview.devices.find((d: any) => d.id === paired.deviceId).username).toBe('joshua@example.com');
    expect(overview.devices.find((d: any) => d.id === main.deviceId).userId).not.toBeNull();
    expect(overview.devices.find((d: any) => d.id === main.deviceId).username).toBe('muhammadfha86@gmail.com');

    const rot = await webReq(env, '/api/admin/devices/key', { id: paired.deviceId }, admin);
    expect(rot.status).toBe(200);
    const newKey = ((await rot.json()) as any).key as string;
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': paired.key } })).status).toBe(401);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': newKey } })).status).toBe(200);

    const disable = await webReq(env, '/api/admin/users/disabled', { id: userId, disabled: true }, admin);
    expect(disable.status).toBe(200);
    const reOverview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(reOverview.users.find((u: any) => u.id === userId).disabled).toBe(true);
  });


  it('creates a main phone key twice and rotates it on the second call', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const first = await makeMainKey(env, admin);
    const second = await call(env, '/api/device-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
      body: '{}',
    });
    expect(second.status).toBe(200);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': first.key } })).status).toBe(401);
  });

  it('rotating the main phone key links the device to the admin account when user_id is null', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { deviceId } = await makeMainKey(env, admin);
    await (env.DB as any).prepare('UPDATE devices SET user_id = NULL WHERE id = ?').bind(deviceId).run();
    const rot = await call(env, '/api/device-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
      body: '{}',
    });
    expect(rot.status).toBe(200);
    const row = await (env.DB as any).prepare('SELECT user_id FROM devices WHERE id = ?').bind(deviceId).first<{ user_id: number | null }>();
    expect(row?.user_id).not.toBeNull();
  });
});

describe('migrations', () => {
  it('migration 0001 creates the users table', async () => {
    const env = makeEnv();
    const res = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first();
    expect(res).toBeTruthy();
  });

  it('migration 0003 and 0004 leave the schema usable', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    const names = tables.results.map((r: any) => r.name);
    expect(names).toContain('users');
    expect(names).toContain('devices');
    expect(names).toContain('sign_in_alerts');
    // Migration 0004 creates a users row for the admin email when missing.
    const row = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind('workforme903@gmail.com').first<{ id: number }>();
    expect(row).toBeTruthy();
    expect(row!.id).toBeGreaterThan(0);
  });
});

describe('admin-linked device unlock', () => {
  it('unlocks with the admin password', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const ADMIN = 'workforme903@gmail.com';
    const APASS = 'admin-pass-12345';
    const setup = await call(env, '/auth/setup', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': '203.0.113.50',
      },
      body: new URLSearchParams({ email: ADMIN, password: APASS, repeat: APASS }).toString(),
    });
    expect(setup.status).toBe(303);

    const row = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(ADMIN).first<{ id: number }>();
    const userId = row!.id;
    const paired = await pairNewDevice(env, admin, 'Admin phone', userId);

    const ok = await jsonReq(env, '/api/device/unlock', { password: APASS }, { 'x-device-key': paired.key });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as any;
    expect(data.email).toBe(ADMIN);

    const wrong = await jsonReq(env, '/api/device/unlock', { password: 'wrong-password' }, { 'x-device-key': paired.key });
    expect(wrong.status).toBe(401);
  });
});

describe('user-linked device unlock', () => {
  it('unlocks with the user password and rejects a wrong one', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin, 'joshua@example.com', 'joshua-pass-1');
    const paired = await pairNewDevice(env, admin, 'Joshua phone', userId);

    const ok = await jsonReq(env, '/api/device/unlock', { password: 'joshua-pass-1' }, { 'x-device-key': paired.key });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as any;
    expect(data.email).toBe('joshua@example.com');

    const wrong = await jsonReq(env, '/api/device/unlock', { password: 'wrong-password' }, { 'x-device-key': paired.key });
    expect(wrong.status).toBe(401);
  });
});

describe('unlock rate limit', () => {
  it('locks after 8 failed tries for 5 minutes', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const ADMIN = 'workforme903@gmail.com';
    const APASS = 'admin-pass-12345';
    const setup = await call(env, '/auth/setup', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': '203.0.113.50',
      },
      body: new URLSearchParams({ email: ADMIN, password: APASS, repeat: APASS }).toString(),
    });
    expect(setup.status).toBe(303);
    const row = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(ADMIN).first<{ id: number }>();
    const paired = await pairNewDevice(env, admin, 'Admin phone', row!.id);

    for (let i = 0; i < 8; i++) {
      const r = await jsonReq(env, '/api/device/unlock', { password: 'wrong-password' }, { 'x-device-key': paired.key });
      expect(r.status).toBe(401);
    }
    const limited = await jsonReq(env, '/api/device/unlock', { password: APASS }, { 'x-device-key': paired.key });
    expect(limited.status).toBe(429);
  });
});

describe('admin sign-in accept and refuse', () => {
  it('a second admin sign in is pending until accepted; refused sessions die', async () => {
    const env = makeEnv();
    const first = await adminSession(env, 'workforme903@gmail.com');
    const APASS = 'admin-pass-12345';
    await call(env, '/auth/setup', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': '203.0.113.50',
      },
      body: new URLSearchParams({ email: 'workforme903@gmail.com', password: APASS, repeat: APASS }).toString(),
    });

    const second = await formLogin(env, 'workforme903@gmail.com', APASS, '203.0.113.51');
    expect(second.status).toBe(303);
    const secondCookie = cookieFrom(second, 'mg_session');
    expect(secondCookie).toBeTruthy();
    const blocked = await call(env, '/api/state', { headers: { cookie: `mg_session=${secondCookie}` } });
    expect(blocked.status).toBe(403);

    const alerts = (await (await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${first}` } })).json()) as any;
    const pending = alerts.alerts.find((a: any) => a.status === 'pending');
    expect(pending).toBeTruthy();
    const decide = await webReq(env, '/api/admin/alerts/decide', { id: pending.id, accept: true }, first);
    expect(decide.status).toBe(200);

    const okState = await call(env, '/api/state', { headers: { cookie: `mg_session=${secondCookie}` } });
    expect(okState.status).toBe(200);
  });
});

describe('delete user account', () => {
  it('admin-only: no session gets 401 and non-admin gets 403', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin);
    // no session
    const noSess = await jsonReq(env, '/api/admin/users/delete', { id });
    expect(noSess.status).toBe(401);
    // non-admin user session
    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const nonAdmin = await call(env, '/api/admin/users/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `mg_session=${user}`, 'x-myguard': 'web' },
      body: JSON.stringify({ id }),
    });
    expect(nonAdmin.status).toBe(403);
  });

  it('delete unknown id returns 404', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const res = await webReq(env, '/api/admin/users/delete', { id: 999999 }, admin);
    expect(res.status).toBe(404);
  });

  it('delete user without phones removes the user', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'nophone@example.com', 'nophone-pass-1');
    const del = await webReq(env, '/api/admin/users/delete', { id }, admin);
    expect(del.status).toBe(200);
    const data = (await del.json()) as any;
    expect(data.devices).toBe(0);

    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.users.find((u: any) => u.id === id)).toBeUndefined();

    // create same email again works
    const again = await webReq(env, '/api/admin/users', { email: 'nophone@example.com', password: 'nophone-pass-2' }, admin);
    expect(again.status).toBe(200);

    // deleted user login fails
    const login = await formLogin(env, 'nophone@example.com', 'nophone-pass-1');
    expect(login.headers.get('location')).toBe('/login?e=bad');
  });

  it('delete user with a phone removes both and its app/scan rows', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'phoneuser@example.com', 'phone-pass-1');
    const paired = await pairNewDevice(env, admin, 'Phone user phone', id);
    await jsonReq(env, '/api/scan', scanBody([appPayload()]), { 'x-device-key': paired.key });

    // counts before
    const appsBefore = (await (env.DB as any).prepare('SELECT COUNT(*) AS n FROM apps WHERE device_id = ?').bind(paired.deviceId).first<{ n: number }>()).n;
    const scansBefore = (await (env.DB as any).prepare('SELECT COUNT(*) AS n FROM scans WHERE device_id = ?').bind(paired.deviceId).first<{ n: number }>()).n;
    expect(appsBefore).toBeGreaterThan(0);
    expect(scansBefore).toBeGreaterThan(0);

    const del = await webReq(env, '/api/admin/users/delete', { id }, admin);
    expect(del.status).toBe(200);
    const data = (await del.json()) as any;
    expect(data.devices).toBe(1);

    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.users.find((u: any) => u.id === id)).toBeUndefined();
    expect(overview.devices.find((d: any) => d.id === paired.deviceId)).toBeUndefined();

    const appsAfter = (await (env.DB as any).prepare('SELECT COUNT(*) AS n FROM apps WHERE device_id = ?').bind(paired.deviceId).first<{ n: number }>()).n;
    const scansAfter = (await (env.DB as any).prepare('SELECT COUNT(*) AS n FROM scans WHERE device_id = ?').bind(paired.deviceId).first<{ n: number }>()).n;
    expect(appsAfter).toBe(0);
    expect(scansAfter).toBe(0);

    // second delete returns 404
    const second = await webReq(env, '/api/admin/users/delete', { id }, admin);
    expect(second.status).toBe(404);
  });

  it('delete is idempotent enough: unknown after delete', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'idem@example.com', 'idem-pass-1');
    await webReq(env, '/api/admin/users/delete', { id }, admin);
    const res = await webReq(env, '/api/admin/users/delete', { id }, admin);
    expect(res.status).toBe(404);
  });
});

describe('password reset chain checks', () => {
  it('create user -> login ok', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin, 'chain@example.com', 'chain-pass-1');
    const u = await userSession(env, 'chain@example.com', 'chain-pass-1');
    const { data } = await stateOf(env, u);
    expect(data.signedInAs).toBe('chain@example.com');
  });

  it('reset password -> old fails, new works', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'reset@example.com', 'old-pass-123');
    const reset = await webReq(env, '/api/admin/users/password', { id, password: 'new-pass-456' }, admin);
    expect(reset.status).toBe(200);
    const oldLogin = await formLogin(env, 'reset@example.com', 'old-pass-123');
    expect(oldLogin.headers.get('location')).toBe('/login?e=bad');
    const newSession = await userSession(env, 'reset@example.com', 'new-pass-456');
    const { data } = await stateOf(env, newSession);
    expect(data.signedInAs).toBe('reset@example.com');
  });

  it('password shorter than 8 rejected with its message', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'short@example.com', 'short-pass-1');
    const res = await webReq(env, '/api/admin/users/password', { id, password: 'short' }, admin);
    expect(res.status).toBe(400);
    const data = (await res.json()) as any;
    expect(String(data.error)).toContain('8');
  });

  it('create duplicate email rejected', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin, 'dup@example.com', 'dup-pass-123');
    const dup = await webReq(env, '/api/admin/users', { email: 'DUP@Example.com', password: 'dup-pass-456' }, admin);
    expect(dup.status).toBe(400);
    const data = (await dup.json()) as any;
    expect(String(data.error)).toContain('already exists');
  });

  it('disable -> reset -> enable -> new works', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'disreset@example.com', 'orig-pass-123');
    await webReq(env, '/api/admin/users/disabled', { id, disabled: true }, admin);
    const reset = await webReq(env, '/api/admin/users/password', { id, password: 'reset-pass-456' }, admin);
    expect(reset.status).toBe(200);
    // disabled login shows disabled message even with new password
    const disabledLogin = await formLogin(env, 'disreset@example.com', 'reset-pass-456');
    expect(disabledLogin.headers.get('location')).toBe('/login?e=disabled');
    await webReq(env, '/api/admin/users/disabled', { id, disabled: false }, admin);
    const ok = await userSession(env, 'disreset@example.com', 'reset-pass-456');
    const { data } = await stateOf(env, ok);
    expect(data.signedInAs).toBe('disreset@example.com');
  });
});
