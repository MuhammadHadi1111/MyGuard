const enc = new TextEncoder();

export const SESSION_COOKIE = 'mg_session';
export const OAUTH_STATE_COOKIE = 'mg_oauth_state';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

/** Admin emails used when the env values are not set. */
export const DEFAULT_ADMIN_EMAILS = ['workforme903@gmail.com', 'muhammadfha86@gmail.com'];

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

/** The two admin emails: defaults, overridden by env ALLOWED_EMAIL and ALLOWED_EMAIL_2. */
export function adminEmails(env: { ALLOWED_EMAIL?: string; ALLOWED_EMAIL_2?: string }): string[] {
  const first = normalizeEmail(env.ALLOWED_EMAIL) || DEFAULT_ADMIN_EMAILS[0];
  const second = normalizeEmail(env.ALLOWED_EMAIL_2) || DEFAULT_ADMIN_EMAILS[1];
  return [...new Set([first, second])];
}

export function isAdminEmail(env: { ALLOWED_EMAIL?: string; ALLOWED_EMAIL_2?: string }, email: string | null | undefined): boolean {
  const e = normalizeEmail(email);
  return !!e && adminEmails(env).includes(e);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

export function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Constant-time compare of two hex strings. The timing does not depend on
 * where the two strings differ. (Use on digests, so lengths are equal.)
 */
export function constantTimeEqualHex(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Compare two secrets in constant time without leaking their lengths:
 * both are hashed first, then the fixed-length digests are compared.
 */
export async function timingSafeEqualSecret(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  return constantTimeEqualHex(ha, hb);
}

export async function hmacSignHex(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return bytesToHex(new Uint8Array(sig));
}

// ---------------------------------------------------------------------------
// Passwords: PBKDF2-SHA256 (WebCrypto). Workers allow at most 100,000 rounds.
// ---------------------------------------------------------------------------

export const PBKDF2_ITERATIONS = 100_000;

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as unknown as BufferSource, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/** Hash a password for storage: `pbkdf2$iterations$saltHex$hashHex`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

/** Check a password against a stored hash. Returns false for a bad or missing hash. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 200_000) return false;
  if (!/^[0-9a-f]+$/i.test(parts[2]) || !/^[0-9a-f]+$/i.test(parts[3])) return false;
  try {
    const candidate = await pbkdf2(password, hexToBytes(parts[2]), Math.floor(iterations));
    return constantTimeEqualHex(bytesToHex(candidate), parts[3].toLowerCase());
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Sessions: base64(json).hex(hmac). Admin, user and device tokens.
// ---------------------------------------------------------------------------

export type Role = 'admin' | 'user' | 'device';

export interface TokenPayload {
  r: Role;
  /** admin: email. user: user id. device: device id. */
  e?: string;
  u?: number;
  d?: number;
  /** username (display only) */
  n?: string;
  /** user session version (to end old sessions on password reset or disable) */
  v?: number;
  /** random nonce so every token is unique, even two logins in the same second */
  j?: string;
  /** admin: id of the sign-in alert. a = accepted sign in, p = waiting for accept */
  a?: number;
  p?: number;
  /** admin: signed in with the GitHub backup link */
  g?: boolean;
  iat: number;
  exp: number;
}

export interface Session {
  role: 'admin' | 'user';
  email: string;
  userId?: number;
  username?: string;
  exp: number;
  /** admin session that waits for Accept or Refuse before it can go on */
  pendingAlertId?: number;
}

async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const body = btoa(JSON.stringify({ ...payload, j: randomHex(12) }));
  const sig = await hmacSignHex(body, secret);
  return `${body}.${sig}`;
}

export async function verifyToken(
  token: string | undefined,
  secret: string,
  now: number = Date.now(),
): Promise<TokenPayload | null> {
  if (!token || !secret) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (sig.length !== 64) return null;
  const expected = await hmacSignHex(body, secret);
  if (!constantTimeEqualHex(expected, sig)) return null;
  let parsed: TokenPayload;
  try {
    parsed = JSON.parse(atob(body)) as TokenPayload;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(now / 1000)) return null;
  if (parsed.r !== 'admin' && parsed.r !== 'user' && parsed.r !== 'device') return null;
  return parsed;
}

export async function createAdminSession(
  email: string,
  secret: string,
  now: number = Date.now(),
  opts: { alertId?: number; pendingAlertId?: number; viaGithub?: boolean } = {},
): Promise<string> {
  const nowSec = Math.floor(now / 1000);
  return signToken(
    {
      r: 'admin',
      e: normalizeEmail(email),
      ...(opts.alertId ? { a: opts.alertId } : {}),
      ...(opts.pendingAlertId ? { p: opts.pendingAlertId } : {}),
      ...(opts.viaGithub ? { g: true } : {}),
      iat: nowSec,
      exp: nowSec + SESSION_TTL_SEC,
    },
    secret,
  );
}

export async function createUserSession(
  userId: number,
  username: string,
  ver: number,
  secret: string,
  now: number = Date.now(),
): Promise<string> {
  const nowSec = Math.floor(now / 1000);
  return signToken(
    { r: 'user', u: userId, n: username, v: ver, iat: nowSec, exp: nowSec + SESSION_TTL_SEC },
    secret,
  );
}

/** Short token returned to the app after a correct account unlock. */
export async function createDeviceSession(
  deviceId: number,
  username: string,
  secret: string,
  ttlSec: number = 60 * 60 * 24 * 7,
  now: number = Date.now(),
): Promise<string> {
  const nowSec = Math.floor(now / 1000);
  return signToken(
    { r: 'device', d: deviceId, n: username, iat: nowSec, exp: nowSec + ttlSec },
    secret,
  );
}

export function isLoginConfigured(env: {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
}): boolean {
  return Boolean(
    env.GITHUB_CLIENT_ID?.trim() &&
      env.GITHUB_CLIENT_SECRET?.trim() &&
      env.SESSION_SECRET &&
      env.SESSION_SECRET.length >= 16,
  );
}

// ---------------------------------------------------------------------------
// GitHub OAuth (admin login)
// ---------------------------------------------------------------------------

export function githubAuthorizeUrl(clientId: string, origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/auth/callback`,
    scope: 'user:email',
    state,
    allow_signup: 'false',
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export async function githubExchangeCode(
  clientId: string,
  clientSecret: string,
  code: string,
  origin: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const res = await fetchImpl('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: `${origin}/auth/callback`,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: unknown };
    return typeof data.access_token === 'string' && data.access_token ? data.access_token : null;
  } catch {
    return null;
  }
}

export interface GithubEmail {
  email: string;
  verified: boolean;
  primary: boolean;
}

export async function githubVerifiedEmails(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GithubEmail[]> {
  try {
    const res = await fetchImpl('https://api.github.com/user/emails', {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'MyGuard',
        'x-github-api-version': '2022-11-28',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (e): e is GithubEmail =>
          !!e && typeof e === 'object' && typeof (e as GithubEmail).email === 'string',
      )
      .map((e) => ({ email: e.email, verified: e.verified === true, primary: e.primary === true }));
  } catch {
    return [];
  }
}

/** True only when GitHub shows a verified email that is one of the admin emails. */
export function emailIsAllowed(
  emails: GithubEmail[],
  allowed: string | string[] | { ALLOWED_EMAIL?: string; ALLOWED_EMAIL_2?: string },
): boolean {
  const list =
    typeof allowed === 'string'
      ? [normalizeEmail(allowed)].filter(Boolean)
      : Array.isArray(allowed)
        ? allowed.map(normalizeEmail).filter(Boolean)
        : adminEmails(allowed);
  if (list.length === 0) return false;
  return emails.some((e) => e.verified && list.includes(normalizeEmail(e.email)));
}

// ---------------------------------------------------------------------------
// Device key (sent by the phone in the X-Device-Key header)
// ---------------------------------------------------------------------------

/** Check the phone's key against the stored SHA-256 hash in constant time. */
export async function verifyDeviceKey(provided: string | null, storedHash: string | null): Promise<boolean> {
  if (!storedHash) return false;
  const candidate = await sha256Hex(provided ?? '');
  return constantTimeEqualHex(candidate, storedHash);
}
