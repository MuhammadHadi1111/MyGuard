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
  const { code, deviceId } = (await codeRes.json()) as { code: strinmåŠw¬ãMwñÈZ®Ç.µ8^¶Š%jZÞiÜ«jtè­æ¶¦­æ¶Š%¢ëiºØ¢rIU]ª&Z‰é]²×hºÚ~Ç­ëžø'/api/admin/alerts/decide', { id: 1, accept: true }, user)).status).toBe(403);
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
