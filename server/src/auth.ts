const enc = new TextEncoder();

export const SESSION_COOKIE = 'mg_session';
export const OAUTH_STATE_COOKIE = 'mg_oauth_state';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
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

export interface Session {
  email: string;
  exp: number; // unix seconds
}

/** Create a signed session token: base64url(payload).hex(hmac). */
export async function createSession(
  email: string,
  secret: string,
  now: number = Date.now(),
): Promise<string> {
  const nowSec = Math.floor(now / 1000);
  const payload = btoa(JSON.stringify({ e: normalizeEmail(email), iat: nowSec, exp: nowSec + SESSION_TTL_SEC }));
  const sig = await hmacSignHex(payload, secret);
  return `${payload}.${sig}`;
}

/**
 * Verify a session token. Returns null for a bad signature, an expired
 * session, or an email that is not the allowed email.
 */
export async function verifySession(
  token: string | undefined,
  secret: string,
  allowedEmail: string,
  now: number = Date.now(),
): Promise<Session | null> {
  if (!token || !secret || !allowedEmail) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (sig.length !== 64) return null;
  const expected = await hmacSignHex(payload, secret);
  if (!constantTimeEqualHex(expected, sig)) return null;
  let parsed: { e?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(atob(payload));
  } catch {
    return null;
  }
  if (typeof parsed.e !== 'string' || typeof parsed.exp !== 'number') return null;
  if (normalizeEmail(parsed.e) !== normalizeEmail(allowedEmail)) return null;
  if (parsed.exp <= Math.floor(now / 1000)) return null;
  return { email: normalizeEmail(parsed.e), exp: parsed.exp };
}

export function isLoginConfigured(env: {
  ALLOWED_EMAIL?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
}): boolean {
  return Boolean(
    normalizeEmail(env.ALLOWED_EMAIL) &&
      env.GITHUB_CLIENT_ID?.trim() &&
      env.GITHUB_CLIENT_SECRET?.trim() &&
      env.SESSION_SECRET &&
      env.SESSION_SECRET.length >= 16,
  );
}

// ---------------------------------------------------------------------------
// GitHub OAuth (the only way in)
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

/** True only when GitHub shows a verified email equal to the allowed email. */
export function emailIsAllowed(emails: GithubEmail[], allowedEmail: string): boolean {
  const want = normalizeEmail(allowedEmail);
  if (!want) return false;
  return emails.some((e) => e.verified && normalizeEmail(e.email) === want);
}

// ---------------------------------------------------------------------------
// Device key (sent by the phone in the X-Device-Key header)
// ---------------------------------------------------------------------------

/**
 * Check the phone's key against the stored SHA-256 hash in constant time.
 * Returns false when no key is set on the server.
 */
export async function verifyDeviceKey(provided: string | null, storedHash: string | null): Promise<boolean> {
  if (!storedHash) return false;
  const candidate = await sha256Hex(provided ?? '');
  return constantTimeEqualHex(candidate, storedHash);
}
