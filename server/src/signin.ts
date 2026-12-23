import { hashPassword, normalizeEmail } from './auth';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ADMIN_PASSWORD_MIN = 12;

// ---------------------------------------------------------------------------
// Admin passwords (the two admin emails choose their own password once)
// ---------------------------------------------------------------------------

export interface AdminPasswordRow {
  email: string;
  pass_hash: string;
  created_at: number;
  updated_at: number;
}

export async function getAdminPassword(db: D1Database, email: string): Promise<AdminPasswordRow | null> {
  return db
    .prepare('SELECT * FROM admin_passwords WHERE email = ?')
    .bind(normalizeEmail(email))
    .first<AdminPasswordRow>();
}

export async function setAdminPassword(db: D1Database, email: string, password: string, now: number): Promise<void> {
  if (password.length < ADMIN_PASSWORD_MIN || password.length > 200) {
    throw new Error(`Use a password with ${ADMIN_PASSWORD_MIN} to 200 characters.`);
  }
  const hash = await hashPassword(password);
  const e = normalizeEmail(email);
  await db
    .prepare(
      `INSERT INTO admin_passwords (email, pass_hash, created_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET pass_hash = excluded.pass_hash, updated_at = excluded.updated_at`,
    )
    .bind(e, hash, now, now)
    .run();
}

// ---------------------------------------------------------------------------
// Admin sign-in alerts
// ---------------------------------------------------------------------------

export type AlertResult = 'ok' | 'first_sign_in' | 'pending' | 'wrong_password' | 'github' | 'refused';
export type AlertStatus = 'accepted' | 'pending' | 'refused' | 'notice';

export interface SignInAlertRow {
  id: number;
  at: number;
  email: string;
  ip: string;
  country: string | null;
  agent: string;
  method: string;
  result: string;
  status: string;
  seen: number;
  decided_at: number | null;
}

export interface SignInAlert {
  id: number;
  at: number;
  email: string;
  ip: string;
  country: string | null;
  agent: string;
  method: string;
  result: string;
  status: string;
}

export function publicAlert(r: SignInAlertRow): SignInAlert {
  return {
    id: r.id,
    at: r.at,
    email: r.email,
    ip: r.ip,
    country: r.country,
    agent: r.agent,
    method: r.method,
    result: r.result,
    status: r.status,
  };
}

export interface NewAlert {
  email: string;
  ip: string;
  country: string | null;
  agent: string;
  method: 'password' | 'github';
  result: AlertResult;
  status: AlertStatus;
}

/** A short plain summary of the browser or device, for the alert row. */
export function summarizeAgent(ua: string | null | undefined): string {
  const raw = (ua ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!raw) return 'Unknown device';
  const browser = /Edg\//.test(raw)
    ? 'Edge'
    : /OPR\//.test(raw)
      ? 'Opera'
      : /Chrome\//.test(raw)
        ? 'Chrome'
        : /Firefox\//.test(raw)
          ? 'Firefox'
          : /Safari\//.test(raw)
            ? 'Safari'
            : '';
  const system = /Android/.test(raw)
    ? 'Android'
    : /iPhone|iPad|iOS/.test(raw)
      ? 'iOS'
      : /Windows/.test(raw)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(raw)
          ? 'Mac'
          : /Linux/.test(raw)
            ? 'Linux'
            : '';
  const short = [browser, system].filter(Boolean).join(' on ');
  return (short ? `${short} - ` : '') + raw.slice(0, 140);
}

export async function addSignInAlert(db: D1Database, a: NewAlert, now: number): Promise<number> {
  const res = await db
    .prepare(
      `INSERT INTO sign_in_alerts (at, email, ip, country, agent, method, result, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      now,
      normalizeEmail(a.email),
      a.ip.slice(0, 60),
      a.country ? a.country.slice(0, 8) : null,
      summarizeAgent(a.agent),
      a.method,
      a.result,
      a.status,
    )
    .run();
  return Number(res.meta.last_row_id);
}

/** True once this admin email has completed one accepted password sign in. */
export async function hasPasswordSignIn(db: D1Database, email: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT id FROM sign_in_alerts WHERE email = ? AND method = 'password' AND status = 'accepted' LIMIT 1")
    .bind(normalizeEmail(email))
    .first<{ id: number }>();
  return !!row;
}

export async function getSignInAlert(db: D1Database, id: number): Promise<SignInAlertRow | null> {
  return db.prepare('SELECT * FROM sign_in_alerts WHERE id = ?').bind(id).first<SignInAlertRow>();
}

/** Newest first. */
export async function listSignInAlerts(db: D1Database, limit = 30): Promise<SignInAlert[]> {
  const rows = await db
    .prepare('SELECT * FROM sign_in_alerts ORDER BY id DESC LIMIT ?')
    .bind(Math.max(1, Math.min(100, limit)))
    .all<SignInAlertRow>();
  return (rows.results ?? []).map(publicAlert);
}

export async function unreadAlertCount(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM sign_in_alerts WHERE seen = 0').first<{ n: number }>();
  return row?.n ?? 0;
}

export async function markAlertsSeen(db: D1Database): Promise<void> {
  await db.prepare('UPDATE sign_in_alerts SET seen = 1 WHERE seen = 0').run();
}

/**
 * Accept or refuse a pending sign in. Only alerts that are still pending can
 * change. The admin panel may decide only the three newest alerts; the
 * pending page may decide its own alert.
 */
export async function decideSignInAlert(
  db: D1Database,
  id: number,
  decision: 'accepted' | 'refused',
  now: number,
  opts: { own?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
  const alert = await getSignInAlert(db, id);
  if (!alert) return { ok: false, error: 'Unknown alert.' };
  if (alert.status !== 'pending') return { ok: false, error: 'This sign in is not waiting for a decision.' };
  if (!opts.own) {
    const recent = await listSignInAlerts(db, 3);
    if (!recent.some((a) => a.id === id)) {
      return { ok: false, error: 'Only the three newest alerts can be accepted or refused here.' };
    }
  }
  await db
    .prepare('UPDATE sign_in_alerts SET status = ?, decided_at = ?, seen = 1 WHERE id = ? AND status = ?')
    .bind(decision, now, id, 'pending')
    .run();
  return { ok: true };
}
