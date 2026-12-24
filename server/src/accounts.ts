import {
  constantTimeEqualHex,
  hashPassword,
  normalizeEmail,
  randomHex,
  sha256Hex,
  verifyPassword,
} from './auth';
import type { DeviceFacts, DeviceHealth, Env } from './types';
import { LATEST_APP_VERSION } from './types';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const PASSWORD_MIN = 8;
/** Users sign in with an email. Old rows with no email use their username. */
export const USER_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX = 254;

export function userEmail(u: { email?: string | null; username: string }): string {
  const e = normalizeEmail(u.email);
  return e || normalizeEmail(u.username) || u.username;
}

// ---------------------------------------------------------------------------
// Login rate limit (counts failures only)
// ---------------------------------------------------------------------------

export const LOGIN_MAX_FAILS = 10;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const UNLOCK_MAX_FAILS = 8;
export const UNLOCK_WINDOW_MS = 5 * 60 * 1000;

export async function tooManyAttempts(
  db: D1Database,
  key: string,
  now: number,
  max: number = LOGIN_MAX_FAILS,
  windowMs: number = LOGIN_WINDOW_MS,
): Promise<boolean> {
  await db.prepare('DELETE FROM login_attempts WHERE ts < ?').bind(now - windowMs).run();
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND ts > ?')
    .bind(key, now - windowMs)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= max;
}

export async function recordFailure(db: D1Database, key: string, now: number): Promise<void> {
  await db.prepare('INSERT INTO login_attempts (key, ts) VALUES (?, ?)').bind(key, now).run();
}

export async function clearFailures(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface UserRow {
  id: number;
  username: string;
  email: string | null;
  pass_hash: string;
  disabled: number;
  sess_ver: number;
  created_at: number;
  last_login_at: number | null;
}

export async function listUsers(db: D1Database) {
  const rows = await db.prepare('SELECT id, username, email, disabled, created_at, last_login_at FROM users ORDER BY username').all<{
    id: number;
    username: string;
    email: string | null;
    disabled: number;
    created_at: number;
    last_login_at: number | null;
  }>();
  const devices = await db.prepare('SELECT id, user_id, name, connected, last_seen_at FROM devices').all<{
    id: number;
    user_id: number | null;
    name: string;
    connected: number;
    last_seen_at: number | null;
  }>();
  return (rows.results ?? []).map((u) => ({
    id: u.id,
    username: u.username,
    email: userEmail(u),
    disabled: u.disabled === 1,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
    devices: (devices.results ?? [])
      .filter((d) => d.user_id === u.id)
      .map((d) => ({ id: d.id, name: d.name, connected: d.connected === 1, lastSeenAt: d.last_seen_at })),
  }));
}

export async function getUser(db: D1Database, id: number): Promise<UserRow | null> {
  return db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
}

/** Look up a user row by email (or username for old rows with no email). */
export async function getUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  const mail = normalizeEmail(email);
  if (!mail) return null;
  return db
    .prepare('SELECT * FROM users WHERE (email IS NOT NULL AND lower(email) = ?1) OR (email IS NULL AND lower(username) = ?1)')
    .bind(mail)
    .first<UserRow>();
}

/** Create a normal user account by email. No self sign up: only the admin panel calls this. */
export async function createUser(db: D1Database, email: string, password: string, now: number): Promise<number> {
  const mail = normalizeEmail(email);
  if (!mail || mail.length > EMAIL_MAX || !USER_EMAIL_RE.test(mail)) {
    throw new Error('Use a full email address, for example name@example.com.');
  }
  if (password.length < PASSWORD_MIN || password.length > 200) {
    throw new Error(`Use a password with ${PASSWORD_MIN} to 200 characters.`);
  }
  const taken = await db
    .prepare('SELECT id FROM users WHERE lower(email) = ? OR (email IS NULL AND lower(username) = ?)')
    .bind(mail, mail)
    .first();
  if (taken) throw new Error('That email already exists.');
  const hash = await hashPassword(password);
  const res = await db
    .prepare('INSERT INTO users (username, email, pass_hash, disabled, sess_ver, created_at) VALUES (?, ?, ?, 0, 1, ?)')
    .bind(mail, mail, hash, now)
    .run();
  return Number(res.meta.last_row_id);
}

/** Remove a user account and every phone linked to it, so no junk is left. */
export async function deleteUser(db: D1Database, id: number): Promise<number> {
  // Collect the phones that belong to this user.
  const devRows = await db
    .prepare('SELECT id FROM devices WHERE user_id = ?')
    .bind(id)
    .all<{ id: number }>();
  const deviceIds = (devRows.results ?? []).map((d) => d.id);

  if (deviceIds.length > 0) {
    // Remove scan_apps rows for scans that belong to these phones.
    const scanRows = await db
      .prepare(`SELECT id FROM scans WHERE device_id IN (${deviceIds.map(() => '?').join(',')})`)
      .bind(...deviceIds)
      .all<{ id: number }>();
    const scanIds = (scanRows.results ?? []).map((s) => s.id);
    if (scanIds.length > 0) {
      await db
        .prepare(`DELETE FROM scan_apps WHERE scan_id IN (${scanIds.map(() => '?').join(',')})`)
        .bind(...scanIds)
        .run();
    }
    await db
      .prepare(`DELETE FROM apps WHERE device_id IN (${deviceIds.map(() => '?').join(',')})`)
      .bind(...deviceIds)
      .run();
    await db
      .prepare(`DELETE FROM scans WHERE device_id IN (${deviceIds.map(() => '?').join(',')})`)
      .bind(...deviceIds)
      .run();
    await db.prepare('DELETE FROM devices WHERE user_id = ?').bind(id).run();
  }

  // Remove any pending login attempts for this user (by id and by email).
  await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(`user:${id}`).run();
  const user = await getUser(db, id);
  if (user) {
    const mail = userEmail(user);
    await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(`email:${mail}`).run();
  }

  await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
  return deviceIds.length;
}

/** Reset the password and end all old sessions of the user. */
export async function setUserPassword(db: D1Database, id: number, password: string): Promise<void> {
  if (password.length < PASSWORD_MIN || password.length > 200) {
    throw new Error(`Use a password with ${PASSWORD_MIN} to 200 characters.`);
  }
  const hash = await hashPassword(password);
  await db
    .prepare('UPDATE users SET pass_hash = ?, sess_ver = sess_ver + 1 WHERE id = ?')
    .bind(hash, id)
    .run();
  await clearFailures(db, `user:${id}`);
}

export async function setUserDisabled(db: D1Database, id: number, disabled: boolean): Promise<void> {
  await db
    .prepare('UPDATE users SET disabled = ?, sess_ver = sess_ver + 1 WHERE id = ?')
    .bind(disabled ? 1 : 0, id)
    .run();
}

/**
 * Check an email and password. Returns the user row for a good login.
 * Old rows have no email: their username is compared as the email.
 */
export async function verifyUserLogin(
  db: D1Database,
  email: string,
  password: string,
): Promise<UserRow | null> {
  const mail = normalizeEmail(email);
  const row = await db
    .prepare('SELECT * FROM users WHERE (email IS NOT NULL AND lower(email) = ?1) OR (email IS NULL AND lower(username) = ?1)')
    .bind(mail)
    .first<UserRow>();
  if (!row) {
    // Still do the work, so a missing user and a wrong password take the same time.
    await verifyPassword(password, 'pbkdf2$100000$00$00');
    return null;
  }
  const ok = await verifyPassword(password, row.pass_hash);
  if (!ok) return null;
  return row;
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export interface DeviceRow {
  id: number;
  user_id: number | null;
  name: string;
  key_hash: string | null;
  is_main: number;
  connected: number;
  created_at: number;
  last_seen_at: number | null;
  last_scan_at: number | null;
  app_version: string | null;
  health_json: string;
  device_json: string;
  pairing_hash: string | null;
  pairing_expires_at: number | null;
}

export interface DeviceWithUser extends DeviceRow {
  username: string | null;
  user_email: string | null;
  user_disabled: number | null;
}

export const PAIR_TTL_MS = 15 * 60 * 1000;
const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeDeviceKey(): string {
  return randomHex(24);
}

function makePairCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += PAIR_ALPHABET[b % PAIR_ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export function normalizePairCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function listDevices(db: D1Database): Promise<DeviceWithUser[]> {
  const rows = await db
    .prepare(
      `SELECT d.*, u.username AS username, COALESCE(u.email, u.username) AS user_email, u.disabled AS user_disabled
       FROM devices d LEFT JOIN users u ON u.id = d.user_id
       ORDER BY d.is_main DESC, d.id ASC`,
    )
    .all<DeviceWithUser>();
  return rows.results ?? [];
}

export async function getDevice(db: D1Database, id: number): Promise<DeviceWithUser | null> {
  return db
    .prepare(
      `SELECT d.*, u.username AS username, COALESCE(u.email, u.username) AS user_email, u.disabled AS user_disabled
       FROM devices d LEFT JOIN users u ON u.id = d.user_id WHERE d.id = ?`,
    )
    .bind(id)
    .first<DeviceWithUser>();
}

/** Find a connected device by its device key. Returns null for a wrong or empty key. */
export async function deviceByKey(db: D1Database, key: string | null | undefined): Promise<DeviceWithUser | null> {
  if (!key) return null;
  const hash = await sha256Hex(key);
  const row = await db
    .prepare(
      `SELECT d.*, u.username AS username, COALESCE(u.email, u.username) AS user_email, u.disabled AS user_disabled
       FROM devices d LEFT JOIN users u ON u.id = d.user_id
       WHERE d.key_hash = ? AND d.connected = 1`,
    )
    .bind(hash)
    .first<DeviceWithUser>();
  if (!row) return null;
  // key_hash is a SHA-256 digest; compare again in constant time.
  if (!constantTimeEqualHex(row.key_hash ?? '', hash)) return null;
  return row;
}

async function nextMainFlag(db: D1Database): Promise<number> {
  const any = await db.prepare('SELECT id FROM devices WHERE is_main = 1 LIMIT 1').first();
  return any ? 0 : 1;
}

/** Create a device with a device key at once (used for the main phone). */
export async function createDeviceWithKey(
  db: D1Database,
  name: string,
  userId: number | null,
  now: number,
): Promise<{ id: number; key: string }> {
  const key = makeDeviceKey();
  const hash = await sha256Hex(key);
  const main = await nextMainFlag(db);
  const label = name.trim().slice(0, 60) || 'My phone';
  const res = await db
    .prepare(
      `INSERT INTO devices (user_id, name, key_hash, is_main, connected, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`,
    )
    .bind(userId, label, hash, main, now)
    .run();
  return { id: Number(res.meta.last_row_id), key };
}

/** Create a not-yet-connected device with a pairing code. The phone gets its key when it pairs. */
export async function createPairing(
  db: D1Database,
  name: string,
  userId: number | null,
  now: number,
): Promise<{ deviceId: number; code: string; expiresAt: number }> {
  const code = makePairCode();
  const hash = await sha256Hex(normalizePairCode(code));
  const main = await nextMainFlag(db);
  const expiresAt = now + PAIR_TTL_MS;
  const label = name.trim().slice(0, 60) || 'New phone';
  const res = await db
    .prepare(
      `INSERT INTO devices (user_id, name, key_hash, is_main, connected, created_at, pairing_hash, pairing_expires_at)
       VALUES (?, ?, NULL, ?, 0, ?, ?, ?)`,
    )
    .bind(userId, label, main, now, hash, expiresAt)
    .run();
  return { deviceId: Number(res.meta.last_row_id), code, expiresAt };
}

/** The phone sends the pairing code and gets a device key. One use only. */
export async function pairDevice(
  db: D1Database,
  code: string,
  now: number,
): Promise<{ device: DeviceWithUser; key: string } | null> {
  const hash = await sha256Hex(normalizePairCode(code));
  const row = await db
    .prepare('SELECT id FROM devices WHERE pairing_hash = ? AND pairing_expires_at > ? AND connected = 0')
    .bind(hash, now)
    .first<{ id: number }>();
  if (!row) return null;
  const key = makeDeviceKey();
  const keyHash = await sha256Hex(key);
  await db
    .prepare(
      'UPDATE devices SET key_hash = ?, connected = 1, pairing_hash = NULL, pairing_expires_at = NULL, last_seen_at = ? WHERE id = ?',
    )
    .bind(keyHash, now, row.id)
    .run();
  const device = await getDevice(db, row.id);
  if (!device) return null;
  return { device, key };
}

/** Give a connected device a new key. The old key stops working at once. */
export async function rotateDeviceKey(db: D1Database, id: number): Promise<string> {
  const key = makeDeviceKey();
  const hash = await sha256Hex(key);
  await db.prepare('UPDATE devices SET key_hash = ?, connected = 1 WHERE id = ?').bind(hash, id).run();
  return key;
}

export async function disconnectDevice(db: D1Database, id: number): Promise<void> {
  await db
    .prepare("UPDATE devices SET connected = 0, key_hash = NULL, pairing_hash = NULL WHERE id = ?")
    .bind(id)
    .run();
}

export async function setMainDevice(db: D1Database, id: number): Promise<void> {
  await db.batch([
    db.prepare('UPDATE devices SET is_main = 0 WHERE is_main = 1'),
    db.prepare('UPDATE devices SET is_main = 1, connected = 1 WHERE id = ?').bind(id),
  ]);
}

export async function renameDevice(db: D1Database, id: number, name: string): Promise<void> {
  await db.prepare('UPDATE devices SET name = ? WHERE id = ?').bind(name.trim().slice(0, 60) || 'My phone', id).run();
}

export interface SeenInfo {
  appVersion?: string | null;
  health?: DeviceHealth | null;
  device?: DeviceFacts | null;
}

/** Record that the phone checked in (scan, verdict poll or unlock). */
export async function touchDevice(db: D1Database, device: DeviceRow, now: number, info: SeenInfo = {}): Promise<void> {
  const sets: string[] = ['last_seen_at = ?'];
  const args: unknown[] = [now];
  if (info.appVersion !== undefined) {
    sets.push('app_version = ?');
    args.push(info.appVersion ? String(info.appVersion).slice(0, 20) : null);
  }
  if (info.health) {
    sets.push('health_json = ?');
    args.push(JSON.stringify(info.health).slice(0, 2000));
  }
  args.push(device.id);
  await db.prepare(`UPDATE devices SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
}

// ---------------------------------------------------------------------------
// Device health (for every device, shown in the admin panel)
// ---------------------------------------------------------------------------

export interface DeviceProblem {
  code: string;
  text: string;
  hint: string;
}

function fmtDuration(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} days`;
}

const NOT_RUNNING_MS = 30 * 60 * 1000;
const OFFLINE_MS = 24 * 60 * 60 * 1000;

/**
 * Health problems for one device. It uses only what the phone reported about
 * itself (permissions, alarm, battery state) and when it last checked in.
 * It cannot see another phone's files or damage.
 */
export function deviceProblems(device: DeviceRow, now: number, latestVersion: string = LATEST_APP_VERSION): DeviceProblem[] {
  const out: DeviceProblem[] = [];
  if (device.connected === 0) return out;
  let health: DeviceHealth = {};
  try {
    const parsed = JSON.parse(device.health_json || '{}');
    if (parsed && typeof parsed === 'object') health = parsed as DeviceHealth;
  } catch {
    health = {};
  }

  const seen = device.last_seen_at ?? 0;
  if (!seen) {
    out.push({
      code: 'never_seen',
      text: 'This device has not checked in yet.',
      hint: 'Open MyGuard on that phone and tap "Scan now".',
    });
  } else {
    const age = now - seen;
    if (age > NOT_RUNNING_MS) {
      out.push({
        code: 'app_not_running',
        text: `The app has not checked in for ${fmtDuration(age)}.`,
        hint: 'Open MyGuard on that phone and tap "Scan now". The alarm is set again.',
      });
    }
    if (age > OFFLINE_MS) {
      out.push({
        code: 'offline_too_long',
        text: `The phone has been offline for ${fmtDuration(age)}.`,
        hint: 'Check that the phone has internet and that MyGuard is still installed (Settings > Apps > MyGuard).',
      });
    }
  }

  if (health.scanAlarmSet === false) {
    out.push({
      code: 'scan_alarm_off',
      text: 'The 10-minute scan alarm is off.',
      hint: 'Open MyGuard on that phone and tap "Scan now". The alarm is set again.',
    });
  }
  if (health.exactAlarm === false) {
    out.push({
      code: 'exact_alarm_off',
      text: 'Exact alarms are not allowed. Scans can be late.',
      hint: 'On that phone: Settings > Apps > Special app access > Alarms & reminders > MyGuard > Allow.',
    });
  }
  if (health.notifications === false) {
    out.push({
      code: 'notifications_off',
      text: 'Notifications are blocked. Risk warnings will not show.',
      hint: 'On that phone: Settings > Apps > MyGuard > Notifications > Allow.',
    });
  }
  if (health.batteryOk === false) {
    out.push({
      code: 'battery_saver',
      text: 'Battery optimization is on for MyGuard. Android may stop scans.',
      hint: 'On that phone: open MyGuard > Device checks, then turn off battery optimization and allow auto-launch.',
    });
  }
  if (device.app_version && device.app_version !== latestVersion) {
    out.push({
      code: 'update_available',
      text: `The app is version ${device.app_version}. The newest version is ${latestVersion}.`,
      hint: 'Install the new APK from GitHub Actions > Build Android APK on that phone.',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Admin overview: every device, every user, hidden count, trusted apps
// ---------------------------------------------------------------------------

export async function adminOverview(env: Env, now: number) {
  const db = env.DB;
  const devices = await listDevices(db);
  const hiddenRows = await db
    .prepare('SELECT device_id, COUNT(*) AS n FROM apps WHERE hidden = 1 AND removed = 0 GROUP BY device_id')
    .all<{ device_id: number; n: number }>();
  const hiddenMap = new Map((hiddenRows.results ?? []).map((r) => [r.device_id, r.n]));
  const trustedRows = await db
    .prepare(
      `SELECT a.package, a.label, a.device_id, d.name AS device_name
       FROM apps a JOIN devices d ON d.id = a.device_id
       WHERE a.trusted = 1 AND a.removed = 0 ORDER BY a.label, a.package`,
    )
    .all<{ package: string; label: string; device_id: number; device_name: string }>();

  const deviceList = devices.map((d) => {
    let facts: DeviceFacts = {};
    try {
      facts = JSON.parse(d.device_json || '{}') as DeviceFacts;
    } catch {
      facts = {};
    }
    return {
      id: d.id,
      name: d.name,
      isMain: d.is_main === 1,
      connected: d.connected === 1,
      userId: d.user_id,
      username: d.username,
      email: d.user_email ?? d.username,
      userDisabled: d.user_disabled === 1,
      keySet: Boolean(d.key_hash),
      appVersion: d.app_version,
      lastSeenAt: d.last_seen_at,
      lastScanAt: d.last_scan_at,
      model: [facts.manufacturer, facts.model].filter(Boolean).join(' ').trim() || null,
      android: facts.android ?? null,
      hiddenCount: hiddenMap.get(d.id) ?? 0,
      problems: deviceProblems(d, now),
    };
  });

  return {
    now,
    latestVersion: LATEST_APP_VERSION,
    devices: deviceList,
    users: await listUsers(db),
    trustedApps: (trustedRows.results ?? []).map((r) => ({
      package: r.package,
      label: r.label,
      deviceId: r.device_id,
      deviceName: r.device_name,
    })),
    honesty:
      'MyGuard can only report what each phone tells it about itself (app version, permissions, alarm, battery state, last check-in). It cannot see files or damage on another phone.',
  };
}
