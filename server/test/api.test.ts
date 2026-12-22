import { afterEach, describe, expect, it } from 'vitest';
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
    ALLOWED_EMAIL: 'hadi@example.com',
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

/** Run the GitHub OAuth callback with a fake GitHub, return the session cookie. */
async function login(env: Env, email: string, verified = true): Promise<Response> {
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
  return call(env, `/auth/callback?code=abc&state=${state}`, {
    headers: { cookie: `mg_oauth_state=${state}` },
  });
}

async function sessionFor(env: Env): Promise<string> {
  const res = await login(env, 'Hadi@Example.com');
  expect(res.status).toBe(302);
  const session = cookieFrom(res, 'mg_session');
  expect(session).toBeTruthy();
  return session!;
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
    ...over,
  };
}

function scanBody(apps: unknown[], over: Record<string, unknown> = {}) {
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
    },
    apps,
    ...over,
  };
}

function jsonReq(env: Env, path: string, body: unknown, headers: Record<string, string>) {
  return call(env, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

describe('login wall', () => {
  it('sends visitors to the login page and blocks the app without a session', async () => {
    const env = makeEnv();
    const root = await call(env, '/');
    expect(root.status).toBe(302);
    expect(root.headers.get('location')).toBe('/login');

    const loginPage = await call(env, '/login');
    expect(loginPage.status).toBe(200);
    const html = await loginPage.text();
    expect(html).toContain('Sign in with GitHub');

    const appPage = await call(env, '/app');
    expect(appPage.status).toBe(302);
    expect(appPage.headers.get('location')).toBe('/login');

    const state = await call(env, '/api/state');
    expect(state.status).toBe(401);
    const trust = await jsonReq(env, '/api/trust', { package: 'x', trusted: true }, { 'x-myguard': 'web' });
    expect(trust.status).toBe(401);
  });

  it('shows no way in when the server is not configured', async () => {
    const env = makeEnv({ ALLOWED_EMAIL: '' });
    const loginPage = await call(env, '/login');
    const html = await loginPage.text();
    expect(html).toContain('not set up yet');
    expect(html).not.toContain('/auth/github');
    const start = await call(env, '/auth/github');
    expect(start.status).toBe(503);
  });

  it('blocks a GitHub account with a different email', async () => {
    const env = makeEnv();
    const res = await login(env, 'someone@example.com');
    expect(res.status).toBe(403);
    expect(cookieFrom(res, 'mg_session')).toBeNull();
    const text = await res.text();
    expect(text).toContain('not allowed');
  });

  it('blocks an unverified email', async () => {
    const env = makeEnv();
    const res = await login(env, 'hadi@example.com', false);
    expect(res.status).toBe(403);
    expect(cookieFrom(res, 'mg_session')).toBeNull();
  });

  it('rejects a callback with a wrong state', async () => {
    const env = makeEnv();
    const start = await call(env, '/auth/github');
    const state = cookieFrom(start, 'mg_oauth_state')!;
    const bad = await call(env, `/auth/callback?code=abc&state=wrong`, {
      headers: { cookie: `mg_oauth_state=${state}` },
    });
    expect(bad.status).toBe(400);
  });

  it('allows the owner email and opens the app', async () => {
    const env = makeEnv();
    const session = await sessionFor(env);
    const page = await call(env, '/app', { headers: { cookie: `mg_session=${session}` } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('MyGuard');
    const state = await call(env, '/api/state', { headers: { cookie: `mg_session=${session}` } });
    expect(state.status).toBe(200);
    const data = (await state.json()) as Record<string, any>;
    expect(data.signedInAs).toBe('hadi@example.com');
    expect(data.latestScan).toBeNull();
  });
});

describe('device key and scans', () => {
  it('creates a key, accepts scans with it, and rejects wrong keys', async () => {
    const env = makeEnv();
    const session = await sessionFor(env);
    const web = { cookie: `mg_session=${session}`, 'x-myguard': 'web' };

    // No key set yet: phone is told what to do.
    const noKey = await call(env, '/api/verdicts', { headers: { 'x-device-key': 'anything' } });
    expect(noKey.status).toBe(401);
    expect(((await noKey.json()) as any).error).toContain('No device key');

    // A POST from the web without the custom header is refused.
    const csrf = await jsonReq(env, '/api/device-key', {}, { cookie: web.cookie });
    expect(csrf.status).toBe(403);

    const keyRes = await jsonReq(env, '/api/device-key', {}, web);
    expect(keyRes.status).toBe(200);
    const key = ((await keyRes.json()) as any).key as string;
    expect(key).toMatch(/^[a-f0-9]{64}$/);

    const wrong = await call(env, '/api/verdicts', { headers: { 'x-device-key': 'nope' } });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as any).error).toBe('Device key is wrong.');

    const ping = await call(env, '/api/verdicts', { headers: { 'x-device-key': key } });
    expect(ping.status).toBe(200);

    const apps = [
      appPayload({ package: 'com.whatsapp', label: 'WhatsApp', sha256: '1'.repeat(64), sms: true }),
      appPayload({
        package: 'com.evil.sideload',
        label: 'Evil',
        sha256: '2'.repeat(64),
        installer: null,
        sms: true,
      }),
      appPayload({ package: 'com.example.clean', label: 'Clean', sha256: '3'.repeat(64) }),
      appPayload({ package: 'com.example.access', label: 'Access', sha256: '4'.repeat(64), accessibility: true }),
    ];
    const scan = await jsonReq(env, '/api/scan', scanBody(apps), { 'x-device-key': key });
    expect(scan.status).toBe(200);
    const scanData = (await scan.json()) as any;
    expect(scanData.ok).toBe(true);
    expect(scanData.counts.dangerous).toBe(1);
    expect(scanData.counts.check).toBe(3);
    expect(scanData.counts.ok).toBe(0);
    expect(scanData.alerts.map((a: any) => a.package)).toEqual(['com.evil.sideload']);
    expect(scanData.vtConfigured).toBe(false);

    // State as the web page sees it.
    const stateRes = await call(env, '/api/state', { headers: { cookie: web.cookie } });
    const state = (await stateRes.json()) as any;
    expect(state.changed).toBe(true);
    expect(state.counts.total).toBe(4);
    expect(state.deviceKey.set).toBe(true);
    expect(state.latestScan.device.model).toBe('OPPO A6t 5G');
    expect(state.deviceNotes.join(' ')).toContain('user certificates');
    expect(state.apps[0].package).toBe('com.evil.sideload');
    expect(state.apps[0].label).toBe('dangerous');
    expect(state.history.length).toBe(1);
    expect(state.history[0].dangerous).toBe(1);

    // Polling with the same version says "nothing changed".
    const same = await call(env, `/api/state?since=${state.version}`, {
      headers: { cookie: web.cookie },
    });
    expect(((await same.json()) as any).changed).toBe(false);

    // Trust the dangerous app: label stays, alert disappears.
    const trust = await jsonReq(env, '/api/trust', { package: 'com.evil.sideload', trusted: true }, web);
    expect(trust.status).toBe(200);
    const verdicts = (await (
      await call(env, '/api/verdicts', { headers: { 'x-device-key': key } })
    ).json()) as any;
    expect(verdicts.alerts).toEqual([]);
    const state2 = (await (
      await call(env, '/api/state', { headers: { cookie: web.cookie } })
    ).json()) as any;
    expect(state2.counts.trusted).toBe(1);
    expect(state2.apps.find((a: any) => a.package === 'com.evil.sideload').label).toBe('dangerous');
    expect(state2.apps.find((a: any) => a.package === 'com.evil.sideload').trusted).toBe(true);

    // Second scan: one app is gone. The unchanged app still sends no hash and keeps the old one.
    const apps2 = apps.slice(0, 3);
    const scan2 = await jsonReq(env, '/api/scan', scanBody(apps2, { full: false, changed: 0 }), {
      'x-device-key': key,
    });
    expect(scan2.status).toBe(200);
    const state3 = (await (
      await call(env, '/api/state', { headers: { cookie: web.cookie } })
    ).json()) as any;
    expect(state3.counts.total).toBe(3);
    expect(state3.apps.some((a: any) => a.package === 'com.example.access')).toBe(false);
    expect(state3.history.length).toBe(2);

    // Scan detail for history.
    const detail = (await (
      await call(env, '/api/scans/1', { headers: { cookie: web.cookie } })
    ).json()) as any;
    expect(detail.scan.id).toBe(1);
    expect(detail.apps.length).toBe(4);

    // Rotate the key: the old key stops working at once.
    const rotated = await jsonReq(env, '/api/device-key', {}, web);
    const newKey = ((await rotated.json()) as any).key as string;
    expect(newKey).not.toBe(key);
    const oldKeyRes = await call(env, '/api/verdicts', { headers: { 'x-device-key': key } });
    expect(oldKeyRes.status).toBe(401);
    const newKeyRes = await call(env, '/api/verdicts', { headers: { 'x-device-key': newKey } });
    expect(newKeyRes.status).toBe(200);
  });

  it('queues VirusTotal work for new hashes when VT is configured', async () => {
    const env = makeEnv({ VT_API_KEY: 'vt-key' });
    const session = await sessionFor(env);
    const web = { cookie: `mg_session=${session}`, 'x-myguard': 'web' };
    const key = ((await (await jsonReq(env, '/api/device-key', {}, web)).json()) as any).key as string;

    const apps = [
      appPayload({ package: 'com.a.one', sha256: 'a'.repeat(64) }),
      appPayload({ package: 'com.a.two', sha256: 'b'.repeat(64) }),
    ];
    const scan = (await (
      await jsonReq(env, '/api/scan', scanBody(apps), { 'x-device-key': key })
    ).json()) as any;
    expect(scan.vtConfigured).toBe(true);
    expect(scan.pendingVt).toBe(2);
    expect(scan.counts.check).toBe(2);
    expect(scan.counts.dangerous).toBe(0);

    const queue = await env.DB.prepare('SELECT COUNT(*) AS n FROM vt_queue').first<{ n: number }>();
    expect(queue?.n).toBe(2);
    const state = (await (
      await call(env, '/api/state', { headers: { cookie: web.cookie } })
    ).json()) as any;
    expect(state.vt.configured).toBe(true);
    expect(state.vt.pending).toBe(2);
    expect(state.apps[0].reason).toContain('queue');
  });

  it('rejects a bad scan payload honestly', async () => {
    const env = makeEnv();
    const session = await sessionFor(env);
    const web = { cookie: `mg_session=${session}`, 'x-myguard': 'web' };
    const key = ((await (await jsonReq(env, '/api/device-key', {}, web)).json()) as any).key as string;

    const badProtocol = await jsonReq(env, '/api/scan', scanBody([appPayload()], { protocol: 2 }), {
      'x-device-key': key,
    });
    expect(badProtocol.status).toBe(400);
    expect(((await badProtocol.json()) as any).error).toContain('protocol');

    const badHash = await jsonReq(env, '/api/scan', scanBody([appPayload({ sha256: 'xyz' })]), {
      'x-device-key': key,
    });
    expect(badHash.status).toBe(400);
    expect(((await badHash.json()) as any).error).toContain('sha256');

    const noAuth = await jsonReq(env, '/api/scan', scanBody([appPayload()]), {});
    expect(noAuth.status).toBe(401);
  });
});
