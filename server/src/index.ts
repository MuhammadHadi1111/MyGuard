import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  SESSION_TTL_SEC,
  createSession,
  emailIsAllowed,
  githubAuthorizeUrl,
  githubExchangeCode,
  githubVerifiedEmails,
  isLoginConfigured,
  normalizeEmail,
  randomHex,
  sha256Hex,
  timingSafeEqualSecret,
  verifyDeviceKey,
  verifySession,
  type Session,
} from './auth';
import { bumpVersion, getMeta, getVersion, setMeta } from './db';
import { appPage, loginPage, messagePage } from './page';
import {
  PayloadError,
  getScanDetail,
  loadAlerts,
  loadState,
  receiveScan,
} from './state';
import type { Env } from './types';
import { processVtQueue } from './virustotal';

type AppEnv = { Bindings: Env };

const app = new Hono<AppEnv>();

// --- Security headers -------------------------------------------------------
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
  c.header(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
});

// --- Helpers ----------------------------------------------------------------

function isSecure(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === 'https:';
}

function cookieOpts(c: Context<AppEnv>, maxAge: number, path = '/') {
  return {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: 'Lax' as const,
    path,
    maxAge,
  };
}

async function currentSession(c: Context<AppEnv>): Promise<Session | null> {
  const env = c.env;
  if (!isLoginConfigured(env)) return null;
  const token = getCookie(c, SESSION_COOKIE);
  return verifySession(token, env.SESSION_SECRET!, env.ALLOWED_EMAIL!);
}

/** Cookie-authenticated JSON POSTs must come from our own page. */
function webPostAllowed(c: Context<AppEnv>): boolean {
  if (c.req.header('x-myguard') !== 'web') return false;
  const origin = c.req.header('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(c.req.url).host;
  } catch {
    return false;
  }
}

async function jsonBody(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Device-authenticated request: X-Device-Key header, compared in constant time. */
async function requireDevice(c: Context<AppEnv>): Promise<Response | null> {
  const stored = await getMeta(c.env.DB, 'device_key_hash');
  if (!stored) {
    return c.json(
      {
        error:
          'No device key is set on the server. Open the MyGuard website, go to Settings and create a device key.',
      },
      401,
    );
  }
  const provided = c.req.header('x-device-key') ?? null;
  if (!(await verifyDeviceKey(provided, stored))) {
    return c.json({ error: 'Device key is wrong.' }, 401);
  }
  return null;
}

// --- Pages and login --------------------------------------------------------

app.get('/', async (c) => {
  const session = await currentSession(c);
  return c.redirect(session ? '/app' : '/login', 302);
});

app.get('/login', async (c) => {
  const session = await currentSession(c);
  if (session) return c.redirect('/app', 302);
  c.header('Cache-Control', 'no-store');
  return c.html(loginPage(isLoginConfigured(c.env)));
});

app.get('/auth/github', async (c) => {
  const env = c.env;
  if (!isLoginConfigured(env)) {
    return c.html(
      messagePage(
        'Login is not set up',
        'The owner must set ALLOWED_EMAIL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and SESSION_SECRET on the server.',
      ),
      503,
    );
  }
  const state = randomHex(16);
  setCookie(c, OAUTH_STATE_COOKIE, state, cookieOpts(c, 600, '/auth'));
  const origin = new URL(c.req.url).origin;
  return c.redirect(githubAuthorizeUrl(env.GITHUB_CLIENT_ID!.trim(), origin, state), 302);
});

app.get('/auth/callback', async (c) => {
  const env = c.env;
  if (!isLoginConfigured(env)) {
    return c.html(messagePage('Login is not set up', 'The server is missing login settings.'), 503);
  }
  const code = c.req.query('code');
  const state = c.req.query('state');
  const cookieState = getCookie(c, OAUTH_STATE_COOKIE);
  deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/auth' });

  if (!code || !state || !cookieState || !(await timingSafeEqualSecret(state, cookieState))) {
    return c.html(
      messagePage('Login failed', 'The login link is old or not valid. Go back and try again.'),
      400,
    );
  }

  const origin = new URL(c.req.url).origin;
  const token = await githubExchangeCode(
    env.GITHUB_CLIENT_ID!.trim(),
    env.GITHUB_CLIENT_SECRET!.trim(),
    code,
    origin,
  );
  if (!token) {
    return c.html(messagePage('Login failed', 'GitHub did not complete the login. Try again.'), 502);
  }

  const emails = await githubVerifiedEmails(token);
  if (!emailIsAllowed(emails, env.ALLOWED_EMAIL!)) {
    return c.html(
      messagePage(
        'This account is not allowed',
        'Only the owner email address can use this MyGuard server. No account was created.',
      ),
      403,
    );
  }

  const session = await createSession(normalizeEmail(env.ALLOWED_EMAIL), env.SESSION_SECRET!);
  setCookie(c, SESSION_COOKIE, session, cookieOpts(c, SESSION_TTL_SEC));
  return c.redirect('/app', 302);
});

app.post('/logout', (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.redirect('/login', 303);
});

app.get('/app', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.redirect('/login', 302);
  c.header('Cache-Control', 'no-store');
  return c.html(appPage(session.email));
});

// --- Web API (cookie session) -----------------------------------------------

app.get('/api/state', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  c.header('Cache-Control', 'no-store');
  const now = Date.now();
  const sinceRaw = c.req.query('since');
  if (sinceRaw !== undefined) {
    const since = Number(sinceRaw);
    const version = await getVersion(c.env.DB);
    if (Number.isFinite(since) && since === version) {
      return c.json({ changed: false, version });
    }
  }
  const state = await loadState(c.env, now);
  return c.json({ changed: true, signedInAs: session.email, ...state });
});

app.post('/api/trust', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  const body = await jsonBody(c);
  const pkg = typeof body.package === 'string' ? body.package : '';
  const trusted = body.trusted === true;
  if (!pkg) return c.json({ error: 'Missing package.' }, 400);
  const existing = await c.env.DB.prepare('SELECT package FROM apps WHERE package = ?')
    .bind(pkg)
    .first();
  if (!existing) return c.json({ error: 'Unknown app.' }, 404);
  await c.env.DB.prepare('UPDATE apps SET trusted = ?, trusted_at = ? WHERE package = ?')
    .bind(trusted ? 1 : 0, trusted ? Date.now() : null, pkg)
    .run();
  await bumpVersion(c.env.DB);
  return c.json({ ok: true, version: await getVersion(c.env.DB) });
});

app.post('/api/device-key', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  const body = await jsonBody(c);
  let key: string;
  if (body.key !== undefined) {
    if (typeof body.key !== 'string') return c.json({ error: 'The key must be text.' }, 400);
    key = body.key.trim();
    if (key.length < 16 || key.length > 128) {
      return c.json({ error: 'Use a key with 16 to 128 characters.' }, 400);
    }
    if (/\s/.test(key)) return c.json({ error: 'The key must not contain spaces.' }, 400);
  } else {
    key = randomHex(32);
  }
  const hash = await sha256Hex(key);
  await setMeta(c.env.DB, 'device_key_hash', hash);
  await setMeta(c.env.DB, 'device_key_set_at', String(Date.now()));
  await bumpVersion(c.env.DB);
  c.header('Cache-Control', 'no-store');
  // The key is shown one time. Only its hash is stored.
  return c.json({ ok: true, key, version: await getVersion(c.env.DB) });
});

app.get('/api/scans/:id', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Bad scan id.' }, 400);
  c.header('Cache-Control', 'no-store');
  const detail = await getScanDetail(c.env, id);
  if (!detail) return c.json({ error: 'Scan not found.' }, 404);
  return c.json(detail);
});

// --- Device API (X-Device-Key header) ---------------------------------------

app.get('/api/verdicts', async (c) => {
  const denied = await requireDevice(c);
  if (denied) return denied;
  c.header('Cache-Control', 'no-store');
  const now = Date.now();
  const { alerts, pendingVt, version } = await loadAlerts(c.env);
  const last = await c.env.DB.prepare(
    'SELECT id, received_at FROM scans ORDER BY id DESC LIMIT 1',
  ).first<{ id: number; received_at: number }>();
  return c.json({
    ok: true,
    serverTime: now,
    version,
    alerts,
    pendingVt,
    vtConfigured: Boolean(c.env.VT_API_KEY?.trim()),
    lastScanId: last?.id ?? null,
    lastScanAt: last?.received_at ?? null,
  });
});

app.post('/api/scan', async (c) => {
  const denied = await requireDevice(c);
  if (denied) return denied;
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: 'Body must be JSON.' }, 400);
  }
  const now = Date.now();
  try {
    const result = await receiveScan(c.env, raw, now);
    return c.json({
      ok: true,
      serverTime: now,
      scanId: result.scanId,
      version: result.version,
      counts: result.counts,
      alerts: result.alerts,
      pendingVt: result.pendingVt,
      vtConfigured: result.vtConfigured,
    });
  } catch (err) {
    if (err instanceof PayloadError) {
      return c.json({ error: err.message }, 400);
    }
    console.error('scan failed', err);
    return c.json({ error: 'The server could not save the scan.' }, 500);
  }
});

app.notFound((c) => c.json({ error: 'Not found.' }, 404));

app.onError((err, c) => {
  console.error('unhandled error', err);
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Server error.' }, 500);
  return c.html(messagePage('Server error', 'Something went wrong. Try again in a moment.'), 500);
});

// --- Worker entry -----------------------------------------------------------

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, _ctx) {
    try {
      const result = await processVtQueue(env);
      if (result.requested > 0 || result.note) {
        console.log('vt queue', JSON.stringify(result));
      }
    } catch (err) {
      console.error('vt queue failed', err);
    }
  },
} satisfies ExportedHandler<Env>;
