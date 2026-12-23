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
  const data = (await res.json()) as { key: string; deviceId: number };
  return { key: data.key, deviceId: data.deviceId };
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

describe('login wall and roles', () => {
  it('sends visitors to the login page and blocks the app and APIs without a session', async () => {
    const env = makeEnv();
    const root = await call(env, '/');
    expect(root.status).toBe(302);
    expect(root.headers.get('location')).toBe('/login');

    const loginPage = await call(env, '/login');
    expect(loginPage.status).toBe(200);
    const html = await loginPage.text();
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('/auth/github');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('No self sign up');

    const appPage = await call(env, '/app');
    expect(appPage.status).toBe(302);
    expect(appPage.headers.get('location')).toBe('/login');

    expect((await call(env, '/api/state')).status).toBe(401);
    expect((await webReq(env, '/api/trust', { package: 'x', trusted: true }, 'nope')).status).toBe(401);
    expect((await call(env, '/api/admin/overview')).status).toBe(401);
    expect((await jsonReq(env, '/api/admin/users', { username: 'x', password: 'password1' })).status).toBe(401);
  });

  it('admin signs in with GitHub using either of the two default admin emails', async () => {
    const env = makeEnv();
    const first = await adminSession(env, 'WorkForme903@Gmail.com');
    const { data } = await stateOf(env, first);
    expect(data.role).toBe('admin');
    expect(data.signedInAs).toBe('workforme903@gmail.com');

    const second = await githubLogin(env, 'muhammadfha86@gmail.com');
    expect(second.status).toBe(302);
    expect(cookieFrom(second, 'mg_session')).toBeTruthy();
  });

  it('admin emails can be changed with env ALLOWED_EMAIL and ALLOWED_EMAIL_2', async () => {
    const env = makeEnv({ ALLOWED_EMAIL: 'one@example.com', ALLOWED_EMAIL_2: 'two@example.com' });
    const ok = await githubLogin(env, 'two@example.com');
    expect(ok.status).toBe(302);
    const denied = await githubLogin(env, 'workforme903@gmail.com');
    expect(denied.status).toBe(403);
    expect(cookieFrom(denied, 'mg_session')).toBeNull();
  });

  it('blocks a GitHub account with a different email and an unverified email', async () => {
    const env = makeEnv();
    const other = await githubLogin(env, 'someone@example.com');
    expect(other.status).toBe(403);
    expect(cookieFrom(other, 'mg_session')).toBeNull();
    expect(await other.text()).toContain('not allowed');

    const unverified = await githubLogin(env, 'workforme903@gmail.com', false);
    expect(unverified.status).toBe(403);
    expect(cookieFrom(unverified, 'mg_session')).toBeNull();
  });

  it('rejects a callback with a wrong state', async () => {
    const env = makeEnv();
    const start = await call(env, '/auth/github');
    const state = cookieFrom(start, 'mg_oauth_state')!;
    const bad = await call(env, '/auth/callback?code=abc&state=wrong', {
      headers: { cookie: `mg_oauth_state=${state}` },
    });
    expect(bad.status).toBe(400);
  });

  it('admin creates a user by email; the user signs in with email and password', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin, 'joshua@example.com', 'joshua-pass-1');
    expect(id).toBeGreaterThan(0);

    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const { data } = await stateOf(env, user);
    expect(data.role).toBe('user');
    expect(data.signedInAs).toBe('joshua@example.com');

    // Admin-only pages and APIs are blocked for a normal user.
    for (const path of ['/api/admin/overview']) {
      const res = await call(env, path, { headers: { cookie: `mg_session=${user}` } });
      expect(res.status).toBe(403);
    }
    for (const [path, body] of [
      ['/api/admin/users', { username: 'evil', password: 'password-123' }],
      ['/api/admin/users/password', { id, password: 'new-password-1' }],
      ['/api/admin/users/disabled', { id, disabled: true }],
      ['/api/admin/devices/pair', { name: 'x', userId: null }],
      ['/api/admin/devices/key', { id: 1 }],
      ['/api/admin/devices/main', { id: 1 }],
      ['/api/admin/devices/disconnect', { id: 1 }],
      ['/api/device-key', {}],
    ] as const) {
      const res = await webReq(env, path, body, user);
      expect(res.status, path).toBe(403);
    }
  });

  it('does not accept a user session token that claims to be admin', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const [payload, sig] = user.split('.');
    const obj = JSON.parse(atob(payload));
    const forged = `${btoa(JSON.stringify({ ...obj, r: 'admin', e: 'workforme903@gmail.com' }))}.${sig}`;
    const res = await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${forged}` } });
    expect(res.status).toBe(401);
  });

  it('hides login setup details when GitHub env values are missing, and /auth/github still answers', async () => {
    const env = makeEnv({ GITHUB_CLIENT_ID: '', GITHUB_CLIENT_SECRET: '' });
    const loginPage = await call(env, '/login');
    const html = await loginPage.text();
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('not set up');
    expect(html).toContain('name="email"');
    const start = await call(env, '/auth/github');
    expect(start.status).toBe(503);
  });

  it('admin sign-in works only at /auth/github directly and is never linked from the login page', async () => {
    const env = makeEnv();
    const login = await call(env, '/login');
    const html = await login.text();
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('/auth/github');
    expect(html).not.toContain('admin email');

    // The owner opens /auth/github directly; both admin emails get the admin panel.
    const first = await githubLogin(env, 'workforme903@gmail.com');
    expect(first.status).toBe(302);
    const session = cookieFrom(first, 'mg_session');
    expect(session).toBeTruthy();
    const { data } = await stateOf(env, session!);
    expect(data.role).toBe('admin');
    expect(data.signedInAs).toBe('workforme903@gmail.com');

    const second = await githubLogin(env, 'muhammadfha86@gmail.com');
    expect(second.status).toBe(302);
    const session2 = cookieFrom(second, 'mg_session');
    expect(session2).toBeTruthy();
    expect((await stateOf(env, session2!)).data.role).toBe('admin');
  });
});

describe('passwords: wrong password, rate limit, disabled user, reset', () => {
  it('rejects a wrong password without a session', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    const res = await formLogin(env, 'joshua@example.com', 'wrong-password');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/login?e=bad');
    expect(cookieFrom(res, 'mg_session')).toBeNull();
    const unknown = await formLogin(env, 'nobody', 'whatever-123');
    expect(unknown.headers.get('location')).toBe('/login?e=bad');
  });

  it('rate limits login attempts after 10 failures in 15 minutes', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    for (let i = 0; i < 10; i++) {
      const res = await formLogin(env, 'joshua@example.com', 'wrong-password', '203.0.113.9');
      expect(res.headers.get('location')).toBe('/login?e=bad');
    }
    const blocked = await formLogin(env, 'joshua@example.com', 'joshua-pass-1', '203.0.113.9');
    expect(blocked.headers.get('location')).toBe('/login?e=rate');
    expect(cookieFrom(blocked, 'mg_session')).toBeNull();
  });

  it('a good login clears earlier failures; a different IP is not blocked', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    for (let i = 0; i < 6; i++) await formLogin(env, 'joshua@example.com', 'wrong-password', '203.0.113.10');
    const good = await formLogin(env, 'joshua@example.com', 'joshua-pass-1', '203.0.113.10');
    expect(good.headers.get('location')).toBe('/app');
    for (let i = 0; i < 6; i++) await formLogin(env, 'joshua@example.com', 'wrong-password', '203.0.113.10');
    const again = await formLogin(env, 'joshua@example.com', 'joshua-pass-1', '203.0.113.10');
    expect(again.headers.get('location')).toBe('/app');
  });

  it('a disabled user cannot sign in, old sessions stop working, and the device stops sending', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin);
    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const paired = await pairNewDevice(env, admin, 'Joshua phone', id);
    const scan = await jsonReq(env, '/api/scan', scanBody([appPayload()]), { 'x-device-key': paired.key });
    expect(scan.status).toBe(200);

    const off = await webReq(env, '/api/admin/users/disabled', { id, disabled: true }, admin);
    expect(off.status).toBe(200);

    const login = await formLogin(env, 'joshua@example.com', 'joshua-pass-1');
    expect(login.headers.get('location')).toBe('/login?e=disabled');
    expect(cookieFrom(login, 'mg_session')).toBeNull();

    const old = await call(env, '/api/state', { headers: { cookie: `mg_session=${user}` } });
    expect(old.status).toBe(401);

    const scan2 = await jsonReq(env, '/api/scan', scanBody([appPayload()]), { 'x-device-key': paired.key });
    expect(scan2.status).toBe(403);

    // Enable again: the same device key works again and login works.
    await webReq(env, '/api/admin/users/disabled', { id, disabled: false }, admin);
    const ok = await call(env, '/api/verdicts', { headers: { 'x-device-key': paired.key } });
    expect(ok.status).toBe(200);
  });

  it('a password reset ends the old password and the old session', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const id = await makeUser(env, admin);
    const oldSession = await userSession(env, 'joshua@example.com', 'joshua-pass-1');

    const reset = await webReq(env, '/api/admin/users/password', { id, password: 'new-pass-456' }, admin);
    expect(reset.status).toBe(200);

    const oldState = await call(env, '/api/state', { headers: { cookie: `mg_session=${oldSession}` } });
    expect(oldState.status).toBe(401);

    const oldLogin = await formLogin(env, 'joshua@example.com', 'joshua-pass-1');
    expect(oldLogin.headers.get('location')).toBe('/login?e=bad');

    const newSession = await userSession(env, 'joshua@example.com', 'new-pass-456');
    const { data } = await stateOf(env, newSession);
    expect(data.signedInAs).toBe('joshua@example.com');

    const short = await webReq(env, '/api/admin/users/password', { id, password: 'short' }, admin);
    expect(short.status).toBe(400);
  });

  it('rejects weak emails and passwords and duplicate emails', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    expect((await webReq(env, '/api/admin/users', { email: 'not-an-email', password: 'long-enough-1' }, admin)).status).toBe(400);
    expect((await webReq(env, '/api/admin/users', { email: 'joshua@example.com', password: 'short' }, admin)).status).toBe(400);
    await makeUser(env, admin, 'joshua@example.com', 'joshua-pass-1');
    const dup = await webReq(env, '/api/admin/users', { email: 'Joshua@Example.com', password: 'joshua-pass-2' }, admin);
    expect(dup.status).toBe(400);
  });

  it('rejects cross-site POSTs without the x-myguard header', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const res = await jsonReq(env, '/api/admin/users', { email: 'joshua@example.com', password: 'joshua-pass-1' }, {
      cookie: `mg_session=${admin}`,
    });
    expect(res.status).toBe(403);
  });
});

describe('devices, pairing and device keys', () => {
  it('creates a key for the main phone, accepts a scan, and shows state to the admin', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);

    const noKey = await call(env, '/api/verdicts');
    expect(noKey.status).toBe(401);
    const wrong = await call(env, '/api/verdicts', { headers: { 'x-device-key': 'nope' } });
    expect(wrong.status).toBe(401);

    const ping = await call(env, '/api/verdicts', { headers: { 'x-device-key': key } });
    expect(ping.status).toBe(200);
    const pingData = (await ping.json()) as any;
    expect(pingData.account).toBeNull();

    const apps = [
      appPayload({ package: 'com.whatsapp', label: 'WhatsApp', sha256: '1'.repeat(64), sms: true }),
      appPayload({ package: 'com.evil.sideload', label: 'Evil', sha256: '2'.repeat(64), installer: null, sms: true }),
      appPayload({ package: 'com.example.clean', label: 'Clean', sha256: '3'.repeat(64) }),
    ];
    const scan = await jsonReq(env, '/api/scan', scanBody(apps), { 'x-device-key': key });
    expect(scan.status).toBe(200);
    const scanData = (await scan.json()) as any;
    expect(scanData.ok).toBe(true);
    expect(scanData.counts.dangerous).toBe(1);
    expect(scanData.counts.check).toBe(2);
    expect(scanData.alerts.map((a: any) => a.package)).toEqual(['com.evil.sideload']);
    expect(scanData.changes.length).toBe(3);

    const { data } = await stateOf(env, admin);
    expect(data.device.id).toBe(deviceId);
    expect(data.device.isMain).toBe(true);
    expect(data.deviceKey.set).toBe(true);
    expect(data.counts.total).toBe(3);
    expect(data.latestScan.device.model).toBe('OPPO A6t 5G');
    expect(data.apps[0].package).toBe('com.evil.sideload');
    expect(data.history.length).toBe(1);
    expect(data.latestChanges.length).toBe(3);
  });

  it('pairs a new phone with a one-time code; a wrong or reused code fails', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin);
    const codeRes = await webReq(env, '/api/admin/devices/pair', { name: 'Joshua phone', userId }, admin);
    expect(codeRes.status).toBe(200);
    const { code } = (await codeRes.json()) as { code: string };
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const bad = await jsonReq(env, '/api/pair', { code: 'AAAA-BBBB' }, { 'cf-connecting-ip': '198.51.100.1' });
    expect(bad.status).toBe(400);

    const ok = await jsonReq(env, '/api/pair', { code: code.toLowerCase() }, { 'cf-connecting-ip': '198.51.100.1' });
    expect(ok.status).toBe(200);
    const paired = (await ok.json()) as any;
    expect(paired.key.length).toBeGreaterThanOrEqual(32);
    expect(paired.account.username).toBe('joshua@example.com');

    const reuse = await jsonReq(env, '/api/pair', { code }, { 'cf-connecting-ip': '198.51.100.1' });
    expect(reuse.status).toBe(400);

    const ping = await call(env, '/api/verdicts', { headers: { 'x-device-key': paired.key } });
    const pingData = (await ping.json()) as any;
    expect(pingData.account.username).toBe('joshua@example.com');
  });

  it('a normal user sees only their own device and history; other devices give 404', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin);
    const main = await makeMainKey(env, admin);
    const userDevice = await pairNewDevice(env, admin, 'Joshua phone', userId);
    const second = await pairNewDevice(env, admin, 'Second user phone', null);

    await jsonReq(env, '/api/scan', scanBody([appPayload({ package: 'com.main.app', sha256: 'a'.repeat(64) })]), {
      'x-device-key': main.key,
    });
    await jsonReq(env, '/api/scan', scanBody([appPayload({ package: 'com.joshua.app', sha256: 'b'.repeat(64) })]), {
      'x-device-key': userDevice.key,
    });
    await jsonReq(env, '/api/scan', scanBody([appPayload({ package: 'com.other.app', sha256: 'c'.repeat(64) })]), {
      'x-device-key': second.key,
    });

    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    const { data } = await stateOf(env, user);
    expect(data.device.id).toBe(userDevice.deviceId);
    expect(data.devices.map((d: any) => d.id)).toEqual([userDevice.deviceId]);
    expect(data.apps.map((a: any) => a.package)).toEqual(['com.joshua.app']);

    const other = await stateOf(env, user, `?device=${main.deviceId}`);
    expect(other.res.status).toBe(404);
    const other2 = await stateOf(env, user, `?device=${second.deviceId}`);
    expect(other2.res.status).toBe(404);

    // Scan detail: own scan yes, other scan no.
    const ownScan = await call(env, '/api/scans/1', { headers: { cookie: `mg_session=${user}` } });
    expect(ownScan.status).toBe(404); // scan 1 belongs to the main phone

    const adminState = await stateOf(env, admin, `?device=${userDevice.deviceId}`);
    const joshuaScanId = adminState.data.history[0].id;
    const own = await call(env, `/api/scans/${joshuaScanId}`, { headers: { cookie: `mg_session=${user}` } });
    expect(own.status).toBe(200);

    // Trust on another device is not allowed.
    const trustOther = await webReq(env, '/api/trust', { deviceId: main.deviceId, package: 'com.main.app', trusted: true }, user);
    expect(trustOther.status).toBe(404);
    const trustOwn = await webReq(env, '/api/trust', { deviceId: userDevice.deviceId, package: 'com.joshua.app', trusted: true }, user);
    expect(trustOwn.status).toBe(200);
  });

  it('disconnecting a device stops its key; making main moves the badge', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const main = await makeMainKey(env, admin);
    const second = await pairNewDevice(env, admin, 'Second phone', null);

    const mk = await webReq(env, '/api/admin/devices/main', { id: second.deviceId }, admin);
    expect(mk.status).toBe(200);
    let overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    const mains = overview.devices.filter((d: any) => d.isMain).map((d: any) => d.id);
    expect(mains).toEqual([second.deviceId]);

    const disc = await webReq(env, '/api/admin/devices/disconnect', { id: main.deviceId }, admin);
    expect(disc.status).toBe(200);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': main.key } })).status).toBe(401);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': second.key } })).status).toBe(200);

    overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.devices.find((d: any) => d.id === main.deviceId).connected).toBe(false);
  });

  it('rotating the device key stops the old key at once', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);
    const rot = await webReq(env, '/api/device-key', { deviceId }, admin);
    expect(rot.status).toBe(200);
    const newKey = ((await rot.json()) as any).key as string;
    expect(newKey).not.toBe(key);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })).status).toBe(401);
    expect((await call(env, '/api/verdicts', { headers: { 'x-device-key': newKey } })).status).toBe(200);
  });
});

describe('scans: what changed, hidden apps, history', () => {
  it('lists added, updated, removed apps in the what-changed list', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);

    const a1 = appPayload({ package: 'com.a.one', label: 'One', sha256: '1'.repeat(64), versionCode: 1 });
    const a2 = appPayload({ package: 'com.a.two', label: 'Two', sha256: '2'.repeat(64), versionCode: 1 });
    await jsonReq(env, '/api/scan', scanBody([a1, a2]), { 'x-device-key': key });

    const a1b = appPayload({ package: 'com.a.one', label: 'One', sha256: '3'.repeat(64), versionCode: 2 });
    const a3 = appPayload({ package: 'com.a.three', label: 'Three', sha256: '4'.repeat(64) });
    const s2 = (await (await jsonReq(env, '/api/scan', scanBody([a1b, a3]), { 'x-device-key': key })).json()) as any;
    const types = s2.changes.map((c: any) => `${c.type}:${c.package}`).sort();
    expect(types).toEqual(['added:com.a.three', 'removed:com.a.two', 'updated:com.a.one']);

    const { data } = await stateOf(env, admin);
    expect(data.latestChanges.length).toBe(3);
    expect(data.counts.total).toBe(2);
  });

  it('hidden apps stay scanned but are hidden from list, counts, alerts, changes and history', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);

    const visible = appPayload({ package: 'com.visible', label: 'Visible', sha256: '1'.repeat(64) });
    const hiddenEvil = appPayload({
      package: 'com.hidden.evil',
      label: 'Hidden Evil',
      sha256: '2'.repeat(64),
      installer: null,
      sms: true,
      hidden: true,
    });
    const scan = await jsonReq(env, '/api/scan', scanBody([visible, hiddenEvil]), { 'x-device-key': key });
    expect(scan.status).toBe(200);
    const scanData = (await scan.json()) as any;
    expect(scanData.counts.dangerous).toBe(0);
    expect(scanData.alerts).toEqual([]);
    expect(scanData.hiddenCount).toBe(1);
    expect(scanData.changes.map((c: any) => c.package)).toEqual(['com.visible']);

    const { data } = await stateOf(env, admin);
    expect(data.apps.map((a: any) => a.package)).toEqual(['com.visible']);
    expect(data.counts.total).toBe(1);
    expect(data.hiddenCount).toBe(1);
    // Hidden package names are not sent to the website at all, only the count.
    expect(data.hiddenPackages).toBeUndefined();
    expect(data.history[0].appCount).toBe(1);
    expect(data.history[0].dangerous).toBe(0);

    const verdicts = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })).json()) as any;
    expect(verdicts.alerts).toEqual([]);
    expect(verdicts.hiddenCount).toBe(1);

    // The row is still stored and checked.
    const row = await env.DB.prepare('SELECT hidden, removed FROM apps WHERE device_id = ? AND package = ?')
      .bind(deviceId, 'com.hidden.evil')
      .first<{ hidden: number; removed: number }>();
    expect(row?.hidden).toBe(1);
    expect(row?.removed).toBe(0);

    // History detail does not show it either.
    const detail = (await (await call(env, `/api/scans/${data.history[0].id}`, {
      headers: { cookie: `mg_session=${admin}` },
    })).json()) as any;
    expect(detail.apps.map((a: any) => a.package)).toEqual(['com.visible']);

    // Admin overview shows the hidden count only.
    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.devices[0].hiddenCount).toBe(1);
  });

  it('rejects a bad scan payload honestly', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);

    const badProtocol = await jsonReq(env, '/api/scan', scanBody([appPayload()], { protocol: 2 }), { 'x-device-key': key });
    expect(badProtocol.status).toBe(400);
    expect(((await badProtocol.json()) as any).error).toContain('protocol');

    const badHash = await jsonReq(env, '/api/scan', scanBody([appPayload({ sha256: 'xyz' })]), { 'x-device-key': key });
    expect(badHash.status).toBe(400);
    expect(((await badHash.json()) as any).error).toContain('sha256');

    const noAuth = await jsonReq(env, '/api/scan', scanBody([appPayload()]));
    expect(noAuth.status).toBe(401);
  });
});

describe('device health in the admin overview', () => {
  it('reports problems from what the phone says about itself, with a fix hint', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);

    await jsonReq(
      env,
      '/api/scan',
      scanBody([appPayload()], {}, {
        appVersion: '1.0',
        health: { exactAlarm: false, notifications: false, batteryOk: false, scanAlarmSet: false },
      }),
      { 'x-device-key': key },
    );

    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    const dev = overview.devices.find((d: any) => d.id === deviceId);
    const codes = dev.problems.map((p: any) => p.code).sort();
    expect(codes).toEqual(['battery_saver', 'exact_alarm_off', 'notifications_off', 'scan_alarm_off', 'update_available']);
    for (const p of dev.problems) expect(p.hint.length).toBeGreaterThan(5);
    expect(dev.appVersion).toBe('1.0');
    expect(dev.lastScanAt).toBeGreaterThan(0);
    expect(dev.lastSeenAt).toBeGreaterThan(0);
    expect(overview.latestVersion).toBe('1.2');
    expect(overview.honesty).toContain('cannot see files');

    // A healthy check-in with the current version clears the problems.
    await jsonReq(env, '/api/scan', scanBody([appPayload()]), { 'x-device-key': key });
    const overview2 = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview2.devices.find((d: any) => d.id === deviceId).problems).toEqual([]);
  });

  it('lists trusted apps across devices in the admin overview', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key, deviceId } = await makeMainKey(env, admin);
    await jsonReq(env, '/api/scan', scanBody([appPayload({ package: 'com.trust.me', label: 'Trust Me' })]), {
      'x-device-key': key,
    });
    await webReq(env, '/api/trust', { deviceId, package: 'com.trust.me', trusted: true }, admin);
    const overview = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${admin}` } })).json()) as any;
    expect(overview.trustedApps.map((a: any) => a.package)).toEqual(['com.trust.me']);
    expect(overview.users).toEqual([]);
  });
});

describe('app unlock and help chat', () => {
  it('unlocks a linked device with the account password and rate limits wrong tries', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const userId = await makeUser(env, admin);
    const paired = await pairNewDevice(env, admin, 'Joshua phone', userId);

    const wrong = await jsonReq(env, '/api/device/unlock', { password: 'wrong-password' }, { 'x-device-key': paired.key });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as any).error).toBe('Wrong password.');

    const ok = await jsonReq(env, '/api/device/unlock', { password: 'joshua-pass-1' }, { 'x-device-key': paired.key });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as any;
    expect(data.username).toBe('joshua@example.com');
    expect(data.email).toBe('joshua@example.com');
    expect(typeof data.token).toBe('string');

    for (let i = 0; i < 8; i++) {
      await jsonReq(env, '/api/device/unlock', { password: 'wrong-password' }, { 'x-device-key': paired.key });
    }
    const blocked = await jsonReq(env, '/api/device/unlock', { password: 'joshua-pass-1' }, { 'x-device-key': paired.key });
    expect(blocked.status).toBe(429);

    // A device with no account is PIN-only in the app.
    const main = await makeMainKey(env, admin);
    const noAccount = await jsonReq(env, '/api/device/unlock', { password: 'anything' }, { 'x-device-key': main.key });
    expect(noAccount.status).toBe(400);
  });

  it('answers help questions from the local guide when no model key is set', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const unauth = await jsonReq(env, '/api/help', { question: 'How do I set up MyGuard?' });
    expect(unauth.status).toBe(401);

    const res = await jsonReq(
      env,
      '/api/help',
      { question: 'How do I connect a new phone with a pairing code?' },
      { cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.source).toBe('guide');
    expect(data.aiConfigured).toBe(false);
    expect(data.answer.toLowerCase()).toContain('pairing code');
  });

  it('uses the real model when GROQ_API_KEY is set, and falls back to the guide on error', async () => {
    const env = makeEnv({ GROQ_API_KEY: 'groq-key' });
    const admin = await adminSession(env);
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body.messages[0].role).toBe('system');
      expect(body.messages[0].content).toContain('MyGuard');
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Open Settings and tap the button.' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const res = await jsonReq(env, '/api/help', { question: 'How do I open settings?' }, { cookie: `mg_session=${admin}`, 'x-myguard': 'web' });
    const data = (await res.json()) as any;
    expect(data.source).toBe('ai');
    expect(data.aiConfigured).toBe(true);
    expect(data.answer).toBe('Open Settings and tap the button.');
    expect(calls[0]).toContain('api.groq.com');

    // Model error: the fixed guide still answers.
    globalThis.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch;
    const res2 = await jsonReq(env, '/api/help', { question: 'How do hidden apps work?' }, { cookie: `mg_session=${admin}`, 'x-myguard': 'web' });
    const data2 = (await res2.json()) as any;
    expect(data2.source).toBe('guide');
    expect(data2.aiConfigured).toBe(true);
    expect(data2.answer.toLowerCase()).toContain('hidden');

    globalThis.fetch = realFetch;
  });

  it('accepts the device key for help chat too', async () => {
    const env = makeEnv({ GEMINI_API_KEY: 'gem' });
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);
    const res = await jsonReq(
      env,
      '/api/help',
      { question: 'What can MyGuard not see?' },
      { 'x-device-key': key },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.aiConfigured).toBe(true);
    expect(data.answer.length).toBeGreaterThan(10);
  });
});

describe('security review', () => {
  it('sets HttpOnly, SameSite=Lax, Secure cookies with an expiry and a new token on each login', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const first = await formLogin(env, 'nobody', 'x');
    expect(first.status).toBe(303);

    const id = await makeUser(env, admin);
    expect(id).toBeGreaterThan(0);
    const login = await formLogin(env, 'joshua@example.com', 'joshua-pass-1');
    expect(login.status).toBe(303);
    const raw = login.headers.getSetCookie().find((c) => c.startsWith('mg_session='));
    expect(raw).toBeTruthy();
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain('Secure');
    expect(raw).toMatch(/Max-Age=\d+/);
    expect(raw).toContain('Path=/');

    // Session fixation: a second login gives a different token.
    const login2 = await formLogin(env, 'joshua@example.com', 'joshua-pass-1');
    const token1 = cookieFrom(login, 'mg_session');
    const token2 = cookieFrom(login2, 'mg_session');
    expect(token1).toBeTruthy();
    expect(token2).toBeTruthy();
    expect(token1).not.toBe(token2);
    // The old token is not turned into the new one; both are valid only with the right signature.
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${token2}` } })).status).toBe(200);
  });

  it('does not accept a tampered session cookie and rejects it after the secret changes', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const bad = admin.slice(0, -1) + (admin.endsWith('a') ? 'b' : 'a');
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${bad}` } })).status).toBe(401);
    const env2 = { ...env, SESSION_SECRET: 'another-session-secret-long-enough' };
    expect((await call(env2, '/api/state', { headers: { cookie: `mg_session=${admin}` } })).status).toBe(401);
  });

  it('sends security headers, including HSTS and Permissions-Policy on HTTPS', async () => {
    const env = makeEnv();
    const res = await call(env, '/login');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(res.headers.get('permissions-policy')).toContain('geolocation=()');

    // On plain http (local tests) HSTS is not sent.
    const plain = await app.fetch(new Request('http://localhost/login'), env, {} as ExecutionContext);
    expect(plain.headers.get('strict-transport-security')).toBeNull();
  });

  it('refuses a login form post from another site', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);

    const cross = await call(env, '/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://evil.example',
        'cf-connecting-ip': '203.0.113.20',
      },
      body: new URLSearchParams({ email: 'joshua@example.com', password: 'joshua-pass-1' }).toString(),
    });
    expect(cross.status).toBe(403);
    expect(cookieFrom(cross, 'mg_session')).toBeNull();

    const same = await call(env, '/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: BASE,
        'cf-connecting-ip': '203.0.113.21',
      },
      body: new URLSearchParams({ email: 'joshua@example.com', password: 'joshua-pass-1' }).toString(),
    });
    expect(same.status).toBe(303);
    expect(cookieFrom(same, 'mg_session')).toBeTruthy();

  });

  it('clears the session and redirects to /login on POST /logout even with a mismatched Origin, and on GET /logout', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);

    const post = await call(env, '/logout', {
      method: 'POST',
      headers: { origin: 'https://evil.example', cookie: `mg_session=${admin}` },
    });
    expect(post.status).toBe(303);
    expect(post.headers.get('location')).toBe('/login');
    expect(cookieFrom(post, 'mg_session')).toBeNull();

    // GET /logout also signs the person out.
    const get = await call(env, '/logout', {
      headers: { cookie: `mg_session=${admin}` },
    });
    expect(get.status).toBe(303);
    expect(get.headers.get('location')).toBe('/login');
    expect(cookieFrom(get, 'mg_session')).toBeNull();
  });

  it('cookie-authenticated help chat needs the CSRF header', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const noHeader = await jsonReq(env, '/api/help', { question: 'What do the labels mean?' }, { cookie: `mg_session=${admin}` });
    expect(noHeader.status).toBe(403);
    const withHeader = await jsonReq(
      env,
      '/api/help',
      { question: 'What do the labels mean?' },
      { cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
    );
    expect(withHeader.status).toBe(200);
  });

  it('rejects a scan upload that is too large', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const { key } = await makeMainKey(env, admin);
    const huge = JSON.stringify(scanBody([appPayload()])).slice(0, -1) + `,"pad":"${'x'.repeat(2_100_000)}"}`;
    const res = await call(env, '/api/scan', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device-key': key },
      body: huge,
    });
    expect(res.status).toBe(413);
    expect(((await res.json()) as any).error).toContain('too large');
  });

  it('rate limits by email across different IP addresses', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin);
    for (let i = 0; i < 10; i++) {
      const res = await formLogin(env, 'joshua@example.com', 'wrong-password', `198.51.100.${i + 20}`);
      expect(res.headers.get('location')).toBe('/login?e=bad');
    }
    const blocked = await formLogin(env, 'joshua@example.com', 'joshua-pass-1', '198.51.100.99');
    expect(blocked.headers.get('location')).toBe('/login?e=rate');
    expect(cookieFrom(blocked, 'mg_session')).toBeNull();
    // Another username from those IPs still works once the admin exists.
    await makeUser(env, admin, 'maria@example.com', 'maria-pass-1');
    const ok = await formLogin(env, 'maria@example.com', 'maria-pass-1', '198.51.100.99');
    expect(ok.headers.get('location')).toBe('/app');
  });

  it('never writes passwords or session tokens to the log', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    await makeUser(env, admin, 'joshua@example.com', 'joshua-pass-1');
    const calls: string[] = [];
    const origLog = console.log;
    const origErr = console.error;
    console.log = (...a: unknown[]) => { calls.push(a.map(String).join(' ')); };
    console.error = (...a: unknown[]) => { calls.push(a.map(String).join(' ')); };
    try {
      await formLogin(env, 'joshua@example.com', 'wrong-Secret-Pass-987', '203.0.113.77');
      await call(env, '/api/scan', { method: 'POST', headers: { 'x-device-key': 'device-key-secret-1234567890' }, body: '{}' });
      await jsonReq(env, '/api/pair', { code: 'AAAA-BBBB' }, { 'cf-connecting-ip': '203.0.113.78' });
    } finally {
      console.log = origLog;
      console.error = origErr;
    }
    const text = calls.join('\n');
    expect(text).not.toContain('wrong-Secret-Pass-987');
    expect(text).not.toContain('device-key-secret-1234567890');
    expect(text).not.toContain(admin);
  });
});

describe('email login, admin passwords and sign-in alerts', () => {
  const ADMIN = 'workforme903@gmail.com';
  const ADMIN2 = 'muhammadfha86@gmail.com';
  const APASS = 'admin-pass-12345';

  function setupAdmin(env: Env, email = ADMIN, password = APASS) {
    return call(env, '/auth/setup', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': '203.0.113.50',
        'user-agent': 'Mozilla/5.0 (Linux; Android 15; Pixel) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
      },
      body: new URLSearchParams({ email, password, repeat: password }).toString(),
    });
  }

  it('only the two admin emails can set a password; 12+ characters; repeat must match', async () => {
    const env = makeEnv();
    const other = await setupAdmin(env, 'someone@example.com', 'long-enough-pass-1');
    expect(other.status).toBe(303);
    expect(other.headers.get('location')).toBe('/login?e=bad');
    expect(cookieFrom(other, 'mg_session')).toBeNull();
    const short = await setupAdmin(env, ADMIN, 'short');
    expect(short.headers.get('location')).toContain('e=short');
    const mismatch = await call(env, '/auth/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.51' },
      body: new URLSearchParams({ email: ADMIN, password: APASS, repeat: 'other-pass-12345' }).toString(),
    });
    expect(mismatch.headers.get('location')).toContain('e=mismatch');
    // No password was set: the login form sends this admin email to the setup step.
    const login = await formLogin(env, ADMIN, 'anything-123');
    expect(login.status).toBe(303);
    expect(login.headers.get('location')).toBe('/login?setup=' + encodeURIComponent(ADMIN));
    const html = await (await call(env, '/login?setup=' + encodeURIComponent(ADMIN))).text();
    expect(html).toContain('Set your password');
    expect(html).toContain('/auth/setup');
    expect(html).toContain('name="repeat"');
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('middleware');
    const page = await (await call(env, '/login')).text();
    expect(page).toContain('name="email"');
    expect(page).toContain('name="password"');
    expect(page.toLowerCase()).not.toContain('github');
  });

  it('the first admin password sign in is accepted at once; the next one waits for Accept or Refuse', async () => {
    const env = makeEnv();
    const first = await setupAdmin(env);
    expect(first.status).toBe(303);
    expect(first.headers.get('location')).toBe('/app');
    const firstCookie = cookieFrom(first, 'mg_session')!;
    expect(firstCookie).toBeTruthy();
    expect((await stateOf(env, firstCookie)).data.role).toBe('admin');

    const second = await formLogin(env, ADMIN, APASS);
    expect(second.status).toBe(303);
    expect(second.headers.get('location')).toBe('/app');
    const pending = cookieFrom(second, 'mg_session')!;
    expect(pending).toBeTruthy();
    expect(pending).not.toBe(firstCookie);

    const page = await call(env, '/app', { headers: { cookie: `mg_session=${pending}` } });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('New sign in to your admin email');
    expect(html).toContain('Accept');
    expect(html).toContain('Refuse');
    expect(html).toContain(ADMIN);
    expect(html).toContain('203.0.113.5');
    expect(html).toContain('Chrome on Android');
    expect(html).not.toContain('data-tab="users"');

    // The pending session cannot use the API.
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${pending}` } })).status).toBe(403);
    expect((await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${pending}` } })).status).toBe(403);
    expect((await webReq(env, '/api/admin/alerts/decide', { id: 1, accept: true }, pending)).status).toBe(403);

    // A trusted accepted session sees the alert and can accept it from the panel.
    const listRes = await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${firstCookie}` } });
    expect(listRes.status).toBe(200);
    const alerts = (await listRes.json()) as any;
    expect(alerts.alerts[0].status).toBe('pending');
    expect(alerts.alerts[0].email).toBe(ADMIN);
    expect(alerts.alerts[0].ip).toBe('203.0.113.5');
    expect(alerts.alerts[1].result).toBe('first_sign_in');
    expect(alerts.alerts[1].status).toBe('accepted');
    expect(alerts.unread).toBeGreaterThan(0);
    const decision = await webReq(env, '/api/admin/alerts/decide', { id: alerts.alerts[0].id, accept: true }, firstCookie);
    expect(decision.status).toBe(200);
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${pending}` } })).status).toBe(200);
  });


  it('Accept on the pending page lets the session go on; Refuse signs it out and records it', async () => {
    const env = makeEnv();
    const first = cookieFrom(await setupAdmin(env), 'mg_session')!;
    const p1 = cookieFrom(await formLogin(env, ADMIN, APASS), 'mg_session')!;
    const page1 = await (await call(env, '/app', { headers: { cookie: `mg_session=${p1}` } })).text();
    const id1 = Number(/name="id" value="(\d+)"/.exec(page1)![1]);
    const ok = await call(env, '/auth/approve', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `mg_session=${p1}`, origin: BASE },
      body: new URLSearchParams({ id: String(id1), decision: 'accept' }).toString(),
    });
    expect(ok.status).toBe(303);
    expect(ok.headers.get('location')).toBe('/app');
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${p1}` } })).status).toBe(200);

    const p2 = cookieFrom(await formLogin(env, ADMIN, APASS), 'mg_session')!;
    const page2 = await (await call(env, '/app', { headers: { cookie: `mg_session=${p2}` } })).text();
    const id2 = Number(/name="id" value="(\d+)"/.exec(page2)![1]);
    const no = await call(env, '/auth/approve', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `mg_session=${p2}`, origin: BASE },
      body: new URLSearchParams({ id: String(id2), decision: 'refuse' }).toString(),
    });
    expect(no.status).toBe(303);
    expect(no.headers.get('location')).toBe('/login?e=refused');
    expect(cookieFrom(no, 'mg_session')).toBeNull();
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${p2}` } })).status).toBe(401);
    const alerts = (await (await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${first}` } })).json()) as any;
    const refused = alerts.alerts.find((a: any) => a.id === id2);
    expect(refused.status).toBe('refused');
    expect(refused.result).toBe('pending');

    // A pending session cannot decide an alert that is not its own.
    const p3 = cookieFrom(await formLogin(env, ADMIN, APASS), 'mg_session')!;
    const wrong = await call(env, '/auth/approve', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `mg_session=${p3}`, origin: BASE },
      body: new URLSearchParams({ id: String(id1), decision: 'accept' }).toString(),
    });
    expect(wrong.status).toBe(400);
    // Cross-site post to /auth/approve is refused.
    const cross = await call(env, '/auth/approve', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `mg_session=${p3}`, origin: 'https://evil.example' },
      body: new URLSearchParams({ id: String(id1), decision: 'accept' }).toString(),
    });
    expect(cross.status).toBe(403);
  });

  it('a wrong admin password creates an alert, keeps the same error, and is rate limited by email', async () => {
    const env = makeEnv();
    const first = cookieFrom(await setupAdmin(env), 'mg_session')!;
    for (let i = 0; i < 3; i++) {
      const bad = await formLogin(env, ADMIN, 'wrong-password-1', `203.0.113.${60 + i}`);
      expect(bad.headers.get('location')).toBe('/login?e=bad');
      expect(cookieFrom(bad, 'mg_session')).toBeNull();
    }
    const alerts = (await (await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${first}` } })).json()) as any;
    const wrong = alerts.alerts.filter((a: any) => a.result === 'wrong_password');
    expect(wrong.length).toBe(3);
    expect(wrong[0].status).toBe('notice');
    expect(JSON.stringify(alerts)).not.toContain('wrong-password-1');
    for (let i = 0; i < 7; i++) await formLogin(env, ADMIN, 'wrong-password-2', `198.51.100.${i + 30}`);
    const blocked = await formLogin(env, ADMIN, APASS, '198.51.100.99');
    expect(blocked.headers.get('location')).toBe('/login?e=rate');
    expect(cookieFrom(blocked, 'mg_session')).toBeNull();
  });

  it('the second admin email has its own password; the first still has its own setup step', async () => {
    const env = makeEnv();
    const first = await setupAdmin(env, ADMIN2, 'second-admin-pass-1');
    expect(first.status).toBe(303);
    const cookie = cookieFrom(first, 'mg_session')!;
    expect((await stateOf(env, cookie)).data.role).toBe('admin');
    expect((await formLogin(env, ADMIN, 'anything-123')).headers.get('location')).toContain('/login?setup=');
    const wrong = await formLogin(env, ADMIN2, 'not-the-password-1');
    expect(wrong.headers.get('location')).toBe('/login?e=bad');
    // A set password cannot be set again from the setup page.
    const again = await setupAdmin(env, ADMIN2, 'another-admin-pass-1');
    expect(again.headers.get('location')).toContain('e=exists');
    expect(cookieFrom(again, 'mg_session')).toBeNull();
  });

  it('GitHub backup sign in stays accepted, creates an alert, and keeps the password sign in pending', async () => {
    const env = makeEnv();
    await setupAdmin(env);
    const gh = await githubLogin(env, ADMIN);
    expect(gh.status).toBe(302);
    const cookie = cookieFrom(gh, 'mg_session')!;
    expect((await stateOf(env, cookie)).data.role).toBe('admin');
    const again = await formLogin(env, ADMIN, APASS);
    const pending = cookieFrom(again, 'mg_session')!;
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${pending}` } })).status).toBe(403);
    const alerts = (await (await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${cookie}` } })).json()) as any;
    expect(alerts.alerts.some((a: any) => a.method === 'github' && a.status === 'accepted')).toBe(true);
    const top = alerts.alerts[0];
    expect(top.status).toBe('pending');
    expect((await webReq(env, '/api/admin/alerts/decide', { id: top.id, accept: true }, cookie)).status).toBe(200);
    expect((await call(env, '/api/state', { headers: { cookie: `mg_session=${pending}` } })).status).toBe(200);
  });

  it('the admin panel can decide only the three newest pending alerts', async () => {
    const env = makeEnv();
    const first = cookieFrom(await setupAdmin(env), 'mg_session')!;
    for (let i = 0; i < 4; i++) await formLogin(env, ADMIN, APASS);
    const alerts = (await (await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${first}` } })).json()) as any;
    const pending = alerts.alerts.filter((a: any) => a.status === 'pending');
    expect(pending.length).toBe(4);
    const oldest = pending[pending.length - 1];
    const no = await webReq(env, '/api/admin/alerts/decide', { id: oldest.id, accept: true }, first);
    expect(no.status).toBe(400);
    expect(((await no.json()) as any).error).toContain('three newest');
    expect((await webReq(env, '/api/admin/alerts/decide', { id: alerts.alerts[0].id, accept: true }, first)).status).toBe(200);
  });

  it('shows the unread count on the dashboard, marks alerts seen, and keeps alerts admin-only', async () => {
    const env = makeEnv();
    const first = cookieFrom(await setupAdmin(env), 'mg_session')!;
    const st = (await stateOf(env, first)).data;
    expect(st.signInAlerts.unread).toBeGreaterThan(0);
    expect(st.signInAlerts.items.length).toBeGreaterThan(0);
    expect(st.signInAlerts.items[0].agent).toContain('Chrome on Android');
    expect((await call(env, '/api/admin/alerts')).status).toBe(401);
    await makeUser(env, first);
    const user = await userSession(env, 'joshua@example.com', 'joshua-pass-1');
    expect((await stateOf(env, user)).data.signInAlerts).toEqual({ unread: 0, items: [] });
    expect((await call(env, '/api/admin/alerts', { headers: { cookie: `mg_session=${user}` } })).status).toBe(403);
    expect((await webReq(env, '/api/admin/alerts/seen', {}, user)).status).toBe(403);
    expect((await webReq(env, '/api/admin/alerts/decide', { id: 1, accept: true }, user)).status).toBe(403);
    expect((await webReq(env, '/api/admin/alerts/seen', {}, first)).status).toBe(200);
    expect((await stateOf(env, first)).data.signInAlerts.unread).toBe(0);
  });

  it('keeps old rows working: a user with no email signs in with the username as the email', async () => {
    const env = makeEnv();
    const gh = cookieFrom(await githubLogin(env, ADMIN), 'mg_session')!;
    await env.DB.prepare('INSERT INTO users (username, email, pass_hash, disabled, sess_ver, created_at) VALUES (?, NULL, ?, 0, 1, ?)')
      .bind('olduser', await hashPassword('old-pass-1234'), Date.now())
      .run();
    const res = await formLogin(env, 'OldUser', 'old-pass-1234');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/app');
    const st = await stateOf(env, cookieFrom(res, 'mg_session')!);
    expect(st.data.role).toBe('user');
    expect(st.data.signedInAs).toBe('olduser');
    const list = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${gh}` } })).json()) as any;
    expect(list.users.map((u: any) => u.email)).toEqual(['olduser']);
    const newUser = await makeUser(env, gh, 'New.User@Example.com', 'new-user-pass-1');
    expect(newUser).toBeGreaterThan(0);
    const dup = await webReq(env, '/api/admin/users', { email: 'new.user@example.com', password: 'another-pass-1' }, gh);
    expect(dup.status).toBe(400);
    const l2 = (await (await call(env, '/api/admin/overview', { headers: { cookie: `mg_session=${gh}` } })).json()) as any;
    expect(l2.users.map((u: any) => u.email).sort()).toEqual(['new.user@example.com', 'olduser']);
  });

  it('sends sign-in alerts to the main device only, for the phone notification and card', async () => {
    const env = makeEnv();
    const admin = cookieFrom(await setupAdmin(env), 'mg_session')!;
    const main = await makeMainKey(env, admin);
    const other = await pairNewDevice(env, admin, 'Second phone', null);
    const v1 = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': main.key } })).json()) as any;
    expect(v1.signInAlerts.length).toBeGreaterThan(0);
    expect(v1.signInAlerts[0].email).toBe(ADMIN);
    expect(v1.signInAlerts[0].result).toBe('first_sign_in');
    const v2 = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': other.key } })).json()) as any;
    expect(v2.signInAlerts).toEqual([]);
  });
});
