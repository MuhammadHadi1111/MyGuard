import { describe, expect, it } from 'vitest';
import {
  adminEmails,
  constantTimeEqualHex,
  createAdminSession,
  createUserSession,
  emailIsAllowed,
  hashPassword,
  isAdminEmail,
  sha256Hex,
  timingSafeEqualSecret,
  verifyDeviceKey,
  verifyPassword,
  verifyToken,
} from '../src/auth';

const SECRET = 'test-secret-that-is-long-enough';

describe('secret compare', () => {
  it('compares secrets of different lengths in constant time', async () => {
    expect(await timingSafeEqualSecret('abc', 'abc')).toBe(true);
    expect(await timingSafeEqualSecret('abc', 'abd')).toBe(false);
    expect(await timingSafeEqualSecret('abc', 'abcdef')).toBe(false);
    expect(await timingSafeEqualSecret('', '')).toBe(true);
  });

  it('constantTimeEqualHex works on equal and unequal hex', () => {
    expect(constantTimeEqualHex('aabb', 'aabb')).toBe(true);
    expect(constantTimeEqualHex('aabb', 'aabc')).toBe(false);
    expect(constantTimeEqualHex('aabb', 'aa')).toBe(false);
  });
});

describe('admin emails', () => {
  it('uses the two defaults when env values are empty', () => {
    expect(adminEmails({})).toEqual(['workforme903@gmail.com', 'muhammadfha86@gmail.com']);
    expect(isAdminEmail({}, 'WorkForme903@Gmail.com')).toBe(true);
    expect(isAdminEmail({}, 'muhammadfha86@gmail.com')).toBe(true);
    expect(isAdminEmail({}, 'someone@example.com')).toBe(false);
  });

  it('uses ALLOWED_EMAIL and ALLOWED_EMAIL_2 when set', () => {
    const env = { ALLOWED_EMAIL: 'A@example.com', ALLOWED_EMAIL_2: 'b@example.com' };
    expect(adminEmails(env)).toEqual(['a@example.com', 'b@example.com']);
    expect(isAdminEmail(env, 'a@example.com')).toBe(true);
    expect(isAdminEmail(env, 'workforme903@gmail.com')).toBe(false);
  });
});

describe('password hashing', () => {
  it('stores a salted PBKDF2 hash and never the plain password', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash.startsWith('pbkdf2$100000$')).toBe(true);
    expect(hash.includes('correct horse battery')).toBe(false);
    const parts = hash.split('$');
    expect(parts[2].length).toBe(32); // 16-byte salt in hex
    expect(parts[3].length).toBe(64); // 32-byte hash in hex
    const again = await hashPassword('correct horse battery');
    expect(again).not.toBe(hash); // a new salt each time
  });

  it('accepts the right password and rejects a wrong or missing one', async () => {
    const hash = await hashPassword('my-secret-pass');
    expect(await verifyPassword('my-secret-pass', hash)).toBe(true);
    expect(await verifyPassword('my-secret-pas', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
    expect(await verifyPassword('my-secret-pass', null)).toBe(false);
    expect(await verifyPassword('my-secret-pass', 'plain-text')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$1000$zz$00')).toBe(false);
  });
});

describe('session tokens', () => {
  it('creates and verifies an admin token', async () => {
    const token = await createAdminSession('Hadi@Example.com', SECRET);
    const p = await verifyToken(token, SECRET);
    expect(p?.r).toBe('admin');
    expect(p?.e).toBe('hadi@example.com');
  });

  it('creates and verifies a user token with its session version', async () => {
    const token = await createUserSession(7, 'joshua', 3, SECRET);
    const p = await verifyToken(token, SECRET);
    expect(p?.r).toBe('user');
    expect(p?.u).toBe(7);
    expect(p?.v).toBe(3);
    expect(p?.n).toBe('joshua');
  });

  it('rejects a token signed with another secret, tampered with, or expired', async () => {
    const token = await createUserSession(1, 'joshua', 1, SECRET);
    expect(await verifyToken(token, 'another-secret-long-enough')).toBeNull();
    expect(await verifyToken(token + 'x', SECRET)).toBeNull();
    const [payload, sig] = token.split('.');
    const forged = `${btoa(JSON.stringify({ r: 'admin', e: 'evil@example.com', iat: 0, exp: 9999999999 }))}.${sig}`;
    expect(await verifyToken(forged, SECRET)).toBeNull();
    expect(payload).toBeTruthy();
    const old = Date.now() - 40 * 24 * 3600 * 1000;
    const expired = await createUserSession(1, 'joshua', 1, SECRET, old);
    expect(await verifyToken(expired, SECRET)).toBeNull();
    expect(await verifyToken(undefined, SECRET)).toBeNull();
    expect(await verifyToken('', SECRET)).toBeNull();
  });
});

describe('GitHub email allowlist', () => {
  it('allows only a verified email that is one of the admin emails', () => {
    const emails = [
      { email: 'workforme903@gmail.com', verified: false, primary: true },
      { email: 'other@example.com', verified: true, primary: false },
    ];
    expect(emailIsAllowed(emails, {})).toBe(false);
    emails[0].verified = true;
    expect(emailIsAllowed(emails, {})).toBe(true);
    expect(emailIsAllowed(emails, '')).toBe(false);
    expect(emailIsAllowed([{ email: 'muhammadfha86@gmail.com', verified: true, primary: true }], {})).toBe(true);
  });
});

describe('device key', () => {
  it('accepts the right key and rejects wrong or missing keys', async () => {
    const key = 'device-key-1234567890';
    const hash = await sha256Hex(key);
    expect(await verifyDeviceKey(key, hash)).toBe(true);
    expect(await verifyDeviceKey(key + 'x', hash)).toBe(false);
    expect(await verifyDeviceKey(null, hash)).toBe(false);
    expect(await verifyDeviceKey('', hash)).toBe(false);
    expect(await verifyDeviceKey(key, null)).toBe(false);
  });
});
