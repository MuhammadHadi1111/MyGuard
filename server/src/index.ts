import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  SESSION_TTL_SEC,
  createAdminSession,
  createDeviceSession,
  createUserSession,
  emailIsAllowed,
  githubAuthorizeUrl,
  githubExchangeCode,
  githubVerifiedEmails,
  isAdminEmail,
  isLoginConfigured,
  normalizeEmail,
  randomHex,
  sha256Hex,
  timingSafeEqualSecret,
  verifyPassword,
  verifyToken,
  type Session,
} from './auth';
import {
  UNLOCK_MAX_FAILS,
  UNLOCK_WINDOW_MS,
  adminOverview,
  clearFailures,
  createDeviceWithKey,
  createPairing,
  createUser,
  deleteUser,
  deviceByKey,
  disconnectDevice,
  getDevice,
  getUser,
  getUserByEmail,
  listDevices,
  pairDevice,
  recordFailure,
  renameDevice,
  rotateDeviceKey,
  setMainDevice,
  setUserDisabled,
  setUserPassword,
  tooManyAttempts,
  touchDevice,
  userEmail,
  verifyUserLogin,
  type DeviceWithUser,
} from './accounts';
import { bumpVersion, getVersion } from './db';
import { HELP_MAX_QUESTION, helpAnswer } from './help';
import { appPage, approvalPage, loginPage, messagePage, setupPage } from './page';
import {
  ADMIN_PASSWORD_MIN,
  addSignInAlert,
  decideSignInAlert,
  getAdminPassword,
  getSignInAlert,
  hasPasswordSignIn,
  listSignInAlerts,
  markAlertsSeen,
  setAdminPassword,
  unreadAlertCount,
} from './signin';
import {
  PayloadError,
  getScanDetail,
  isVtConfigured,
  loadState,
  loadVerdicts,
  receiveScan,
} from './state';
import type { Env } from './types';
import { processVtQueue } from './virustotal';

type AppEnv = { Bindings: Env };

/** Largest scan upload accepted (bytes of JSON text). */
const MAX_SCAN_BYTES = 2_000_000;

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
  if (isSecure(c)) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  c.header('Permissions-Policy', 'geolocation=(), camera=(), microphone=(), usb=()');
});

// A pending admin sign in cannot use the API or the admin panel until accepted.
app.use('/api/*', async (c, next) => {
  const env = c.env;
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) {
    const payload = await verifyToken(getCookie(c, SESSION_COOKIE), env.SESSION_SECRET);
    if (payload?.r === 'admin' && typeof payload.p === 'number' && typeof payload.e === 'string') {
      const alert = await getSignInAlert(env.DB, payload.p);
      if (alert && alert.status === 'pending' && alert.email === normalizeEmail(payload.e)) {
        return c.json({ error: 'This sign in is waiting for approval. Open the website and tap Accept.' }, 403);
      }
    }
  }
  await next();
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

function clientIp(c: Context<AppEnv>): string {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

/** Read the session cookie and check the role against the database. */
async function currentSession(c: Context<AppEnv>): Promise<Session | null> {
  const env = c.env;
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) return null;
  const token = getCookie(c, SESSION_COOKIE);
  const payload = await verifyToken(token, env.SESSION_SECRET);
  if (!payload) return null;
  if (payload.r === 'admin') {
    if (typeof payload.e !== 'string' || !isAdminEmail(env, payload.e)) return null;
    let pendingAlertId: number | undefined;
    if (typeof payload.p === 'number') {
      // This sign in waits for Accept or Refuse. Refused or removed alerts end it.
      const alert = await getSignInAlert(env.DB, payload.p);
      if (!alert || alert.email !== normalizeEmail(payload.e) || alert.status === 'refused') return null;
      if (alert.status === 'pending') pendingAlertId = alert.id;
    }
    return { role: 'admin', email: normalizeEmail(payload.e), exp: payload.exp, pendingAlertId };
  }
  if (payload.r === 'user' && typeof payload.u === 'number') {
    const user = await getUser(env.DB, payload.u);
    if (!user || user.disabled === 1) return null;
    if (user.sess_ver !== payload.v) return null;
    const mail = userEmail(user);
    return { role: 'user', email: mail, userId: user.id, username: mail, exp: payload.exp };
  }
  return null;
}

/** Cookie-authenticated JSON POSTs must come from our own page. */
function webPostAllowed(c: Context<AppEnv>): boolean {
  if (c.req.header('x-myguard') !== 'web') return false;
  const origin = (c.req.header('origin') ?? '').trim();
  // A missing or "null" origin is allowed only together with the page header.
  if (!origin || origin.toLowerCase() === 'null') return true;
  try {
    return new URL(origin).host === new URL(c.req.url).host;
  } catch {
    return false;
  }
}

/** Form POSTs (login, setup, approve) from another site are refused when the browser tells us the origin. */
function formPostAllowed(c: Context<AppEnv>): boolean {
  const origin = (c.req.header('origin') ?? '').trim();
  const originIsNull = !origin || origin.toLowerCase() === 'null';
  if (!originIsNull) {
    try {
      return new URL(origin).host === new URL(c.req.url).host;
    } catch {
      return false;
    }
  }
  // Origin missing, empty or "null": allow, but check a real Referer too if present.
  const referer = (c.req.header('referer') ?? '').trim();
  if (referer) {
    try {
      return new URL(referer).host === new URL(c.req.url).host;
    } catch {
      // Not a real URL: ignore the Referer.
    }
  }
  return true;
}

/** IP, country and device text for an admin sign-in alert. */
function signInMeta(c: Context<AppEnv>) {
  return {
    ip: clientIp(c),
    country: (c.req.header('cf-ipcountry') ?? '').trim() || null,
    agent: c.req.header('user-agent') ?? '',
  };
}

/** Log an error without request data, secrets or user details. */
function logError(what: string, err: unknown): void {
  const name = err instanceof Error ? err.name : 'Error';
  const msg = (err instanceof Error ? err.message : String(err)).slice(0, 200);
  console.error(`${what}: ${name}: ${msg}`);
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

function str(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/**
 * Device-authenticated request: X-Device-Key header. A device belongs to an
 * account; a disabled account stops its devices too.
 */
async function requireDevice(c: Context<AppEnv>): Promise<{ device: DeviceWithUser } | { response: Response }> {
  const key = c.req.header('x-device-key') ?? null;
  if (!key) {
    return { response: c.json({ error: 'Send the device key in the X-Device-Key header.' }, 401) };
  }
  const device = await deviceByKey(c.env.DB, key);
  if (!device) {
    return { response: c.json({ error: 'Device key is wrong, or this device was disconnected.' }, 401) };
  }
  if (device.user_disabled === 1) {
    return { response: c.json({ error: 'This account is disabled. Ask the admin.' }, 403) };
  }
  return { device };
}

/** Devices that a session may see: all for an admin, own devices for a user. */
async function devicesForSession(env: Env, session: Session) {
  const all = await listDevices(env.DB);
  if (session.role === 'admin') return all;
  return all.filter((d) => d.user_id === session.userId);
}

/** Resolve the device a session asks for, or null when it is not allowed to see it. */
async function resolveDevice(
  c: Context<AppEnv>,
  session: Session,
  requestedId?: number | null,
): Promise<DeviceWithUser | null> {
  const list = await devicesForSession(c.env, session);
  if (list.length === 0) return null;
  if (requestedId && Number.isFinite(requestedId)) {
    return list.find((d) => d.id === requestedId) ?? null;
  }
  return list.find((d) => d.is_main === 1) ?? list.find((d) => d.connected === 1) ?? list[0];
}

function publicDevice(d: DeviceWithUser) {
  return {
    id: d.id,
    name: d.name,
    isMain: d.is_main === 1,
    connected: d.connected === 1,
    linkedUser: d.username ?? null,
  };
}

// --- Pages and login --------------------------------------------------------

app.get('/', async (c) => {
  const session = await currentSession(c);
  return c.redirect(session ? '/app' : '/login', 302);
});

app.get('/login', async (c) => {
  const session = await currentSession(c);
  if (session && !session.pendingAlertId) return c.redirect('/app', 302);
  c.header('Cache-Control', 'no-store');
  const setup = c.req.query('setup');
  if (setup !== undefined) {
    return c.html(setupPage({ email: normalizeEmail(setup), error: c.req.query('e') ?? null }));
  }
  return c.html(
    loginPage({
      error: c.req.query('e') ?? null,
    }),
  );
});

/** Sign in an admin email with a password: first one is auto-accepted, later ones wait. */
async function adminPasswordSignIn(c: Context<AppEnv>, email: string, now: number): Promise<Response> {
  const env = c.env;
  const meta = signInMeta(c);
  const again = await hasPasswordSignIn(env.DB, email);
  const alertId = await addSignInAlert(
    env.DB,
    {
      email,
      ...meta,
      method: 'password',
      result: again ? 'pending' : 'first_sign_in',
      status: again ? 'pending' : 'accepted',
    },
    now,
  );
  const token = await createAdminSession(
    email,
    env.SESSION_SECRET!,
    now,
    again ? { pendingAlertId: alertId } : { alertId },
  );
  setCookie(c, SESSION_COOKIE, token, cookieOpts(c, SESSION_TTL_SEC));
  return c.redirect('/app', 303);
}

app.post('/auth/login', async (c) => {
  const env = c.env;
  const failed = () => c.redirect('/login?e=bad', 303);
  if (!formPostAllowed(c)) {
    return c.html(messagePage('Login blocked', 'The login form must come from the MyGuard page.'), 403);
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    return c.html(messagePage('Login is not set up', 'The server is missing SESSION_SECRET.'), 503);
  }
  let body: Record<string, unknown> = {};
  try {
    body = await c.req.parseBody();
  } catch {
    body = {};
  }
  // The form sends "email". "username" is still read for old cached forms.
  const email = normalizeEmail(str(body.email ?? body.username, 254));
  const password = typeof body.password === 'string' ? body.password.slice(0, 300) : '';
  const now = Date.now();
  const ipKey = `ip:${clientIp(c)}`;
  const emailKey = `email:${email || 'unknown'}`;
  if ((await tooManyAttempts(env.DB, ipKey, now)) || (await tooManyAttempts(env.DB, emailKey, now))) {
    return c.redirect('/login?e=rate', 303);
  }
  if (!email || !password) {
    await recordFailure(env.DB, ipKey, now);
    return failed();
  }
  if (isAdminEmail(env, email)) {
    const rec = await getAdminPassword(env.DB, email);
    if (!rec) {
      // No password yet for this admin email: show the "Set your password" step.
      return c.redirect('/login?setup=' + encodeURIComponent(email), 303);
    }
    const ok = await verifyPassword(password, rec.pass_hash);
    if (!ok) {
      await recordFailure(env.DB, ipKey, now);
      await recordFailure(env.DB, emailKey, now);
      await addSignInAlert(
        env.DB,
        { email, ...signInMeta(c), method: 'password', result: 'wrong_password', status: 'notice' },
        now,
      );
      return failed();
    }
    await clearFailures(env.DB, ipKey);
    await clearFailures(env.DB, emailKey);
    return adminPasswordSignIn(c, email, now);
  }
  const user = await verifyUserLogin(env.DB, email, password);
  if (!user) {
    await recordFailure(env.DB, ipKey, now);
    await recordFailure(env.DB, emailKey, now);
    return failed();
  }
  if (user.disabled === 1) {
    await recordFailure(env.DB, ipKey, now);
    await recordFailure(env.DB, emailKey, now);
    return c.redirect('/login?e=disabled', 303);
  }
  await clearFailures(env.DB, ipKey);
  await clearFailures(env.DB, emailKey);
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, user.id).run();
  const token = await createUserSession(user.id, userEmail(user), user.sess_ver, env.SESSION_SECRET!, now);
  setCookie(c, SESSION_COOKIE, token, cookieOpts(c, SESSION_TTL_SEC));
  return c.redirect('/app', 303);
});

/** First sign in of an admin email: choose the password (12+ characters). */
app.post('/auth/setup', async (c) => {
  const env = c.env;
  if (!formPostAllowed(c)) {
    return c.html(messagePage('Login blocked', 'The login form must come from the MyGuard page.'), 403);
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    return c.html(messagePage('Login is not set up', 'The server is missing SESSION_SECRET.'), 503);
  }
  let body: Record<string, unknown> = {};
  try {
    body = await c.req.parseBody();
  } catch {
    body = {};
  }
  const email = normalizeEmail(str(body.email, 254));
  const password = typeof body.password === 'string' ? body.password.slice(0, 300) : '';
  const repeat = typeof body.repeat === 'string' ? body.repeat.slice(0, 300) : '';
  const now = Date.now();
  const ipKey = `ip:${clientIp(c)}`;
  const emailKey = `email:${email || 'unknown'}`;
  const back = (e: string) => c.redirect('/login?setup=' + encodeURIComponent(email) + '&e=' + e, 303);
  if ((await tooManyAttempts(env.DB, ipKey, now)) || (await tooManyAttempts(env.DB, emailKey, now))) {
    return c.redirect('/login?e=rate', 303);
  }
  if (!isAdminEmail(env, email)) {
    await recordFailure(env.DB, ipKey, now);
    await recordFailure(env.DB, emailKey, now);
    return c.redirect('/login?e=bad', 303);
  }
  if (await getAdminPassword(env.DB, email)) return back('exists');
  if (password.length < ADMIN_PASSWORD_MIN) return back('short');
  if (password !== repeat) return back('mismatch');
  await setAdminPassword(env.DB, email, password, now);
  await clearFailures(env.DB, ipKey);
  await clearFailures(env.DB, emailKey);
  return adminPasswordSignIn(c, email, now);
});

/** Accept or Refuse a pending admin sign in (from the pending page or a trusted session). */
app.post('/auth/approve', async (c) => {
  const env = c.env;
  if (!formPostAllowed(c)) {
    return c.html(messagePage('Blocked', 'The request must come from the MyGuard page.'), 403);
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    return c.html(messagePage('Login is not set up', 'The server is missing SESSION_SECRET.'), 503);
  }
  const payload = await verifyToken(getCookie(c, SESSION_COOKIE), env.SESSION_SECRET);
  if (!payload || payload.r !== 'admin' || typeof payload.e !== 'string' || !isAdminEmail(env, payload.e)) {
    return c.redirect('/login', 303);
  }
  let body: Record<string, unknown> = {};
  try {
    body = await c.req.parseBody();
  } catch {
    body = {};
  }
  const id = Number(body.id);
  const decision = body.decision === 'accept' ? 'accepted' : body.decision === 'refuse' ? 'refused' : null;
  if (!decision || !Number.isInteger(id) || id <= 0) {
    return c.html(messagePage('Could not do it', 'The request was not valid.'), 400);
  }
  // A pending session may decide only its own alert.
  if (typeof payload.p === 'number' && payload.p !== id) {
    return c.html(messagePage('Could not do it', 'The request was not valid.'), 400);
  }
  const isOwnPending = typeof payload.p === 'number' && payload.p === id;
  const res = await decideSignInAlert(env.DB, id, decision, Date.now(), { own: isOwnPending });
  if (decision === 'refused' && isOwnPending) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.redirect('/login?e=refused', 303);
  }
  if (!res.ok) {
    return c.html(messagePage('Could not do it', res.error ?? 'Try again.'), 400);
  }
  return c.redirect('/app', 303);
});

app.get('/auth/github', async (c) => {
  const env = c.env;
  if (!isLoginConfigured(env)) {
    return c.html(
      messagePage(
        'GitHub login is not set up',
        'The owner must set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and SESSION_SECRET on the server. Normal accounts sign in with email and password.',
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
      messagePage(
        'Login failed',
        'The login link is old or not valid. Go back and try again.',
      ),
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
  if (!emailIsAllowed(emails, env)) {
    return c.html(
      messagePage(
        'This account is not allowed',
        'Only the two admin email addresses can use GitHub login. No account was created.',
      ),
      403,
    );
  }
  const matched = emails.find((e) => e.verified && isAdminEmail(env, e.email))!;
  const now = Date.now();
  // The GitHub link is the backup way in: it is accepted at once and recorded.
  const alertId = await addSignInAlert(
    env.DB,
    { email: matched.email, ...signInMeta(c), method: 'github', result: 'github', status: 'accepted' },
    now,
  );
  const session = await createAdminSession(matched.email, env.SESSION_SECRET!, now, { alertId, viaGithub: true });
  setCookie(c, SESSION_COOKIE, session, cookieOpts(c, SESSION_TTL_SEC));
  return c.redirect('/app', 302);
});

app.post('/logout', (c) => {
  // Logging out is harmless from anywhere, so the Origin check does not apply here.
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.redirect('/login', 303);
});

app.get('/logout', (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.redirect('/login', 302);
});

app.get('/app', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.redirect('/login', 302);
  c.header('Cache-Control', 'no-store');
  if (session.pendingAlertId) {
    // A new admin sign in waits here until the admin taps Accept or Refuse.
    const alert = await getSignInAlert(c.env.DB, session.pendingAlertId);
    if (alert) {
      return c.html(
        approvalPage({
          alert: {
            id: alert.id,
            at: alert.at,
            email: alert.email,
            ip: alert.ip,
            country: alert.country,
            agent: alert.agent,
          },
        }),
      );
    }
  }
  return c.html(
    appPage({
      role: session.role,
      signedInAs: session.role === 'admin' ? session.email : session.username ?? '',
    }),
  );
});

// --- Web API (cookie session) -----------------------------------------------

app.get('/api/state', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  c.header('Cache-Control', 'no-store');
  const now = Date.now();
  const deviceIdRaw = c.req.query('device');
  const requested = deviceIdRaw ? Number(deviceIdRaw) : null;
  const list = await devicesForSession(c.env, session);
  const device = await resolveDevice(c, session, requested);
  if (requested && !device) return c.json({ error: 'Unknown device.' }, 404);

  const sinceRaw = c.req.query('since');
  if (sinceRaw !== undefined && !requested) {
    const since = Number(sinceRaw);
    const version = await getVersion(c.env.DB);
    if (Number.isFinite(since) && since === version) {
      return c.json({ changed: false, version });
    }
  }
  const state = await loadState(c.env, device ? device.id : null, now);
  if (device) {
    state.deviceKey = { set: Boolean(device.key_hash), setAt: null };
  }
  return c.json({
    changed: true,
    aiConfigured: Boolean(c.env.GROQ_API_KEY?.trim() || c.env.GEMINI_API_KEY?.trim()),
    role: session.role,
    signedInAs: session.role === 'admin' ? session.email : session.username ?? '',
    signInAlerts:
      session.role === 'admin'
        ? await (async () => {
            try {
              return { unread: await unreadAlertCount(c.env.DB), items: await listSignInAlerts(c.env.DB, 10) };
            } catch {
              return { unread: 0, items: [] };
            }
          })()
        : { unread: 0, items: [] },
    device: device ? publicDevice(device) : null,
    devices: list.filter((d) => session.role === 'admin' || d.connected === 1).map(publicDevice),
    ...state,
  });
});

app.post('/api/trust', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  const body = await jsonBody(c);
  const pkg = str(body.package);
  const trusted = body.trusted === true;
  if (!pkg) return c.json({ error: 'Missing package.' }, 400);
  const deviceId = Number(body.deviceId);
  const device = await resolveDevice(c, session, Number.isFinite(deviceId) && deviceId > 0 ? deviceId : null);
  if (!device) return c.json({ error: 'Unknown device.' }, 404);
  const res = await c.env.DB.prepare(
    'UPDATE apps SET trusted = ?, trusted_at = ? WHERE device_id = ? AND package = ?',
  )
    .bind(trusted ? 1 : 0, trusted ? Date.now() : null, device.id, pkg)
    .run();
  if (!res.meta.changes) return c.json({ error: 'Unknown app.' }, 404);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true, version: await getVersion(c.env.DB) });
});

app.post('/api/device-key', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (session.role !== 'admin') return c.json({ error: 'Only an admin can do this.' }, 403);
  if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  const body = await jsonBody(c);
  // Resolve the signed-in admin's user id, so the main phone is linked to their account.
  let userId: number | null = session.userId ?? null;
  if (userId == null) {
    const user = await getUserByEmail(c.env.DB, session.email);
    if (user) userId = user.id;
  }
  const deviceId = Number(body.deviceId);
  let device = Number.isFinite(deviceId) && deviceId > 0 ? await getDevice(c.env.DB, deviceId) : null;
  if (!device) {
    const list = await listDevices(c.env.DB);
    device = list.find((d) => d.is_main === 1) ?? list[0] ?? null;
  }
  if (!device) {
    // No device yet: make the main phone with a key.
    const created = await createDeviceWithKey(c.env.DB, 'Main phone', userId, Date.now());
    await bumpVersion(c.env.DB);
    return c.json({ ok: true, key: created.key, deviceId: created.id, version: await getVersion(c.env.DB) });
  }
  // Attach the account when the device has none yet.
  if (userId != null && device.user_id == null) {
    await c.env.DB.prepare('UPDATE devices SET user_id = ? WHERE id = ? AND user_id IS NULL')
      .bind(userId, device.id)
      .run();
  }
  let key: string;
  if (body.key !== undefined) {
    if (typeof body.key !== 'string') return c.json({ error: 'The key must be text.' }, 400);
    key = body.key.trim();
    if (key.length < 16 || key.length > 128) {
      return c.json({ error: 'The key must not contain spaces.' }, 400);
    }
    if (/\s/.test(key)) return c.json({ error: 'The key must not contain spaces.' }, 400);
    await c.env.DB.prepare('UPDATE devices SET key_hash = ?, connected = 1 WHERE id = ?')
      .bind(await sha256Hex(key), device.id)
      .run();
  } else {
    key = await rotateDeviceKey(c.env.DB, device.id);
  }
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
  const scan = await c.env.DB.prepare('SELECT device_id FROM scans WHERE id = ?')
    .bind(id)
    .first<{ device_id: number }>();
  if (!scan) return c.json({ error: 'Scan not found.' }, 404);
  const allowed = await devicesForSession(c.env, session);
  if (!allowed.some((d) => d.id === scan.device_id)) return c.json({ error: 'Scan not found.' }, 404);
  c.header('Cache-Control', 'no-store');
  const detail = await getScanDetail(c.env, scan.device_id, id);
  if (!detail) return c.json({ error: 'Scan not found.' }, 404);
  return c.json(detail);
});

// --- Help chat (session or device key) --------------------------------------

app.post('/api/help', async (c) => {
  const session = await currentSession(c);
  if (session) {
    // Cookie-authenticated POSTs must carry the page header (CSRF guard).
    if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  } else {
    const dev = await requireDevice(c);
    if ('response' in dev) return dev.response;
  }
  const body = await jsonBody(c);
  const question = str(body.question, HELP_MAX_QUESTION + 10);
  const res = await helpAnswer(c.env, question);
  return c.json(res);
});

// --- Admin API (admin only, 403 for everyone else) --------------------------

const adminOnly = async (c: Context<AppEnv>): Promise<Session | Response> => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (session.role !== 'admin') return c.json({ error: 'Admin only.' }, 403);
  if (!webPostAllowed(c)) return c.json({ error: 'Bad request origin.' }, 403);
  return session;
};

// --- Admin sign-in alerts ---------------------------------------------------

app.get('/api/admin/alerts', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (session.role !== 'admin') return c.json({ error: 'Admin only.' }, 403);
  c.header('Cache-Control', 'no-store');
  const alerts = await listSignInAlerts(c.env.DB, 30);
  const unread = await unreadAlertCount(c.env.DB);
  return c.json({ alerts, unread, limit: 3 });
});

app.post('/api/admin/alerts/seen', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  await markAlertsSeen(c.env.DB);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

app.post('/api/admin/alerts/decide', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const decision = body.accept === true ? 'accepted' : body.accept === false ? 'refused' : null;
  if (!decision || !Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'Send an alert id and accept: true or false.' }, 400);
  }
  const res = await decideSignInAlert(c.env.DB, id, decision, Date.now());
  if (!res.ok) return c.json({ error: res.error ?? 'Could not do it.' }, 400);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

app.get('/api/admin/overview', async (c) => {
  const session = await currentSession(c);
  if (!session) return c.json({ error: 'Not signed in.' }, 401);
  if (session.role !== 'admin') return c.json({ error: 'Admin only.' }, 403);
  c.header('Cache-Control', 'no-store');
  return c.json(await adminOverview(c.env, Date.now()));
});

app.post('/api/admin/users', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  try {
    // New accounts are made by email. "username" is still read for old cached pages.
    const email = str(body.email ?? body.username, 254);
    const id = await createUser(c.env.DB, email, typeof body.password === 'string' ? body.password : '', Date.now());
    await bumpVersion(c.env.DB);
    return c.json({ ok: true, id });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : 'Could not create the user.' }, 400);
  }
});

app.post('/api/admin/users/password', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const user = Number.isFinite(id) ? await getUser(c.env.DB, id) : null;
  if (!user) return c.json({ error: 'Unknown user.' }, 404);
  try {
    await setUserPassword(c.env.DB, id, typeof body.password === 'string' ? body.password : '');
    return c.json({ ok: true });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : 'Could not set the password.' }, 400);
  }
});

app.post('/api/admin/users/disabled', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const user = Number.isFinite(id) ? await getUser(c.env.DB, id) : null;
  if (!user) return c.json({ error: 'Unknown user.' }, 404);
  await setUserDisabled(c.env.DB, id, body.disabled === true);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

app.post('/api/admin/users/delete', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const user = Number.isFinite(id) ? await getUser(c.env.DB, id) : null;
  if (!user) return c.json({ error: 'Unknown user.' }, 404);
  if (isAdminEmail(c.env, userEmail(user))) {
    return c.json({ error: 'Cannot delete an admin account.' }, 400);
  }
  const devices = await deleteUser(c.env.DB, id);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true, devices });
});

app.post('/api/admin/devices/pair', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const userId = body.userId === null || body.userId === undefined ? null : Number(body.userId);
  if (userId !== null) {
    const user = Number.isFinite(userId) ? await getUser(c.env.DB, userId) : null;
    if (!user) return c.json({ error: 'Unknown user.' }, 404);
  }
  const userIds = userId !== null && Number.isFinite(userId) ? userId : null;
  const res = await createPairing(c.env.DB, str(body.name, 60), userIds, Date.now());
  await bumpVersion(c.env.DB);
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true, ...res });
});

app.post('/api/admin/devices/key', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const device = Number.isFinite(id) ? await getDevice(c.env.DB, id) : null;
  if (!device) return c.json({ error: 'Unknown device.' }, 404);
  const key = await rotateDeviceKey(c.env.DB, id);
  await bumpVersion(c.env.DB);
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true, key, deviceId: id });
});

app.post('/api/admin/devices/main', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const device = Number.isFinite(id) ? await getDevice(c.env.DB, id) : null;
  if (!device) return c.json({ error: 'Unknown device.' }, 404);
  await setMainDevice(c.env.DB, id);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

app.post('/api/admin/devices/disconnect', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const device = Number.isFinite(id) ? await getDevice(c.env.DB, id) : null;
  if (!device) return c.json({ error: 'Unknown device.' }, 404);
  await disconnectDevice(c.env.DB, id);
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

app.post('/api/admin/devices/rename', async (c) => {
  const guard = await adminOnly(c);
  if (guard instanceof Response) return guard;
  const body = await jsonBody(c);
  const id = Number(body.id);
  const device = Number.isFinite(id) ? await getDevice(c.env.DB, id) : null;
  if (!device) return c.json({ error: 'Unknown device.' }, 404);
  await renameDevice(c.env.DB, id, str(body.name, 60));
  await bumpVersion(c.env.DB);
  return c.json({ ok: true });
});

// --- Device API (X-Device-Key header) ---------------------------------------

app.get('/api/verdicts', async (c) => {
  const auth = await requireDevice(c);
  if ('response' in auth) return auth.response;
  const device = auth.device;
  c.header('Cache-Control', 'no-store');
  const now = Date.now();
  await touchDevice(c.env.DB, device, now);
  const set = await loadVerdicts(c.env, device.id, isVtConfigured(c.env));
  const version = await getVersion(c.env.DB);
  const last = await c.env.DB.prepare(
    'SELECT id, received_at FROM scans WHERE device_id = ? ORDER BY id DESC LIMIT 1',
  )
    .bind(device.id)
    .first<{ id: number; received_at: number }>();
  return c.json({
    ok: true,
    serverTime: now,
    version,
    alerts: set.alerts,
    apps: set.apps,
    counts: set.counts,
    pendingVt: set.counts.pendingVt,
    vtConfigured: Boolean(c.env.VT_API_KEY?.trim()),
    lastScanId: last?.id ?? null,
    lastScanAt: last?.received_at ?? null,
    hiddenCount: set.hiddenCount,
    signInAlerts: device.is_main === 1 ? await listSignInAlerts(c.env.DB, 10) : [],
    account:
      device.user_id != null ? { username: device.username, email: device.user_email ?? device.username } : null,
    deviceName: device.name,
  });
});

app.post('/api/scan', async (c) => {
  const auth = await requireDevice(c);
  if ('response' in auth) return auth.response;
  const device = auth.device;
  const declared = Number(c.req.header('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_SCAN_BYTES) {
    return c.json({ error: 'The scan is too large.' }, 413);
  }
  let text: string;
  try {
    text = await c.req.text();
  } catch {
    return c.json({ error: 'Could not read the body.' }, 400);
  }
  if (text.length > MAX_SCAN_BYTES) {
    return c.json({ error: 'The scan is too large.' }, 413);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return c.json({ error: 'Body must be JSON.' }, 400);
  }
  const now = Date.now();
  try {
    const result = await receiveScan(c.env, device.id, raw, now);
    return c.json({
      ok: true,
      serverTime: now,
      scanId: result.scanId,
      version: result.version,
      counts: result.counts,
      alerts: result.alerts,
      pendingVt: result.pendingVt,
      vtConfigured: result.vtConfigured,
      changes: result.changes,
      hiddenCount: result.hiddenCount,
    });
  } catch (err) {
    if (err instanceof PayloadError) {
      console.error('scan payload rejected:', err.message);
      return c.json({ error: err.message }, 400);
    }
    logError('scan failed', err);
    return c.json({ error: 'The server could not save the scan.' }, 500);
  }
});

/** The phone enters the pairing code from the website and gets its device key. */
app.post('/api/pair', async (c) => {
  const body = await jsonBody(c);
  const code = str(body.code, 20);
  if (!code) return c.json({ error: 'Type the pairing code.' }, 400);
  const now = Date.now();
  const ipKey = `pair:${clientIp(c)}`;
  if (await tooManyAttempts(c.env.DB, ipKey, now, 20, 15 * 60 * 1000)) {
    return c.json({ error: 'Too many tries. Wait 15 minutes.' }, 429);
  }
  const paired = await pairDevice(c.env.DB, code, now);
  if (!paired) {
    await recordFailure(c.env.DB, ipKey, now);
    return c.json({ error: 'The pairing code is wrong or too old. Make a new code on the website.' }, 400);
  }
  await clearFailures(c.env.DB, ipKey);
  await bumpVersion(c.env.DB);
  c.header('Cache-Control', 'no-store');
  return c.json({
    ok: true,
    key: paired.key,
    deviceId: paired.device.id,
    deviceName: paired.device.name,
    account:
      paired.device.user_id != null
        ? { username: paired.device.username, email: paired.device.user_email ?? paired.device.username }
        : null,
    serverTime: now,
  });
});

/** App lock: check the linked account password on the server. */
app.post('/api/device/unlock', async (c) => {
  const auth = await requireDevice(c);
  if ('response' in auth) return auth.response;
  const device = auth.device;
  const now = Date.now();
  const key = `unlock:${device.id}`;
  if (await tooManyAttempts(c.env.DB, key, now, UNLOCK_MAX_FAILS, UNLOCK_WINDOW_MS)) {
    return c.json({ error: 'Too many tries. Wait 5 minutes.' }, 429);
  }
  if (device.user_id == null) {
    return c.json({ error: 'This device has no linked account. Set a PIN in the app.' }, 400);
  }
  const user = await getUser(c.env.DB, device.user_id);
  if (!user || user.disabled === 1) {
    return c.json({ error: 'This account is disabled. Ask the admin.' }, 403);
  }
  const email = userEmail(user);
  const body = await jsonBody(c);
  const password = typeof body.password === 'string' ? body.password : '';
  let ok = false;
  if (isAdminEmail(c.env, email)) {
    const rec = await getAdminPassword(c.env.DB, email);
    if (!rec) {
      return c.json({ error: 'No password is set for this account. Set one on the website first.' }, 400);
    }
    ok = await verifyPassword(password, rec.pass_hash);
  } else {
    if (!user.pass_hash) {
      return c.json({ error: 'No password is set for this account. Ask the admin.' }, 400);
    }
    ok = await verifyPassword(password, user.pass_hash);
  }
  if (!ok) {
    await recordFailure(c.env.DB, key, now);
    return c.json({ error: 'Wrong password.' }, 401);
  }
  await clearFailures(c.env.DB, key);
  await touchDevice(c.env.DB, device, now);
  const secret = c.env.SESSION_SECRET;
  const token = secret ? await createDeviceSession(device.id, user.username, secret, undefined, now) : null;
  c.header('Cache-Control', 'no-store');
  return c.json({
    ok: true,
    username: user.username,
    email: userEmail(user),
    token,
    expiresAt: now + 7 * 86_400_000,
  });
});

app.notFound((c) => c.json({ error: 'Not found.' }, 404));

app.onError((err, c) => {
  logError('unhandled error', err);
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Server error.' }, 500);
  return c.html(messagePage('Server error', 'Something went wrong. Try again in a moment.'), 503);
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
      logError('vt queue failed', err);
    }
  },
} satisfies ExportedHandler<Env>;
