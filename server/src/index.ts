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
  deviceByKey,
  disconnectDevice,
  getDevice,
  getUser,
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
  const key = ('[Device-Key' header);
}
