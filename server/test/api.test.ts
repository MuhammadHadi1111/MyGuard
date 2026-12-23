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

    for (const path of ['/api/admin/overview']) {
      const res = await call(env, path, { headers: { cookie: `mg_session=${user}` } });
      expect(res.status).toBe(403);
    }
    for (const [path, body] of [
      ['/api/admin/users', { username: 'x', password: 'password-123' }],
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
    expect(pingData.account).not.toBeNull();
    expect(pingData.account.email).toBe('muhammadfha86@gmail.com');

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

    const ownScan = await call(env, '/api/scans/1', { headers: { cookie: `mg_session=${user}` } });
    expect(ownScan.status).toBe(404);

    const adminState = await stateOf(env, admin, `?device=${userDevice.deviceId}`);
    const joshuaScanId = adminState.data.history[0].id;
    const own = await call(env, `/api/scans/${joshuaScanId}`, { headers: { cookie: `mg_session=${user}` } });
    expect(own.status).toBe(200);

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

  it('creating the main phone key links the device to the admin account', async () => {
    const env = makeEnv();
    const admin = await adminSession(env);
    const res = await call(env, '/api/device-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `mg_session=${admin}`, 'x-myguard': 'web' },
      body: '{}',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { deviceId: number };
    const row = await env.DB.prepare('SELECT user_id FROM devices WHERE id = ?').bind(data.deviceId).first<{ user_id: number | null }>();
    expect(row?.user_id).not.toBeNull();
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
    expect(data.hiddenPackages).toBeUndefined();
    expect(data.history[0].appCount).toBe(1);
    expect(data.history[0].dangerous).toBe(0);

    const verdicts = (await (await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })).json()) as any;
    expect(verdicts.alerts).toEqual([]);
    expect(verdicts.hiddenCount).toBe(1);

    const row = await env.DB.prepare('SELECT hidden, removed FROM apps WHERE device_id = ? AND package = ?')
      .bind(deviceId, 'com.hidden.evil')
      .first<{ hidden: number; removed: number }>();
    expect(row?.hidden).toBe(1);
    expect(row?.removed).toBe(0);

    const detail = (await (await call(env, `/api/scans/${data.history[0].id}`, {
      headers: { cookie: `mg_session=${admin}` },
    })).json()) as any;
    expect(detail.apps.map((a: any) => a.package)).toEqual(['com.visible']);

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
    expect(badHash.status).toBe(200);

    const tolerant = await jsonReq(env, '/api/scan', scanBody([
      appPayload({ package: 'com.good.app', sha256: '' }),
      appPayload({ package: '123bad.pkg', sha256: '1'.repeat(64) }),
    ]), { 'x-device-key': key });
    expect(tolerant.status).toBe(200);
    const tolerantData = (await tolerant.json()) as any;
    expect(tolerantData.counts.total).toBe(1);

    const noAuth = await jsonReq(env, '/api/scan', scanBody([appPayload()]));
    expect(noAuth.status).toBe(401);
  });
});
