import { describe, expect, it } from 'vitest';
import {
  constantTimeEqualHex,
  createSession,
  emailIsAllowed,
  sha256Hex,
  timingSafeEqualSecret,
  verifyDeviceKey,
  verifySession,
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

describe('session token', () => {
  it('accepts a valid token for the allowed email', async () => {
    const token = await createSession('Hadi@Example.com', SECRET);
    const s = await verifySession(token, SECRET, 'hadi@example.com');
    expect(s?.email).toBe('hadi@example.com');
  });

  it('rejects a token signed with another secret or tampered with', async () => {
    const token = await createSession('hadi@example.com', SECRET);
    expect(await verifySession(token, 'another-secret-long-enough', 'hadi@example.com')).toBeNull();
    expect(await verifySession(token + 'x', SECRET, 'hadi@example.com')).toBeNull();
    const [payload, sig] = token.split('.');
    const forged = `${btoa(JSON.stringify({ e: 'evil@example.com', iat: 0, exp: 9999999999 }))}.${sig}`;
    expect(await verifySession(forged, SECRET, 'hadi@example.com')).toBeNull();
    expect(payload).toBeTruthy();
  });

  it('rejects another email even with a valid signature', async () => {
    const token = await createSession('other@example.com', SECRET);
    expect(await verifySession(token, SECRET, 'hadi@example.com')).toBeNull();
  });

  it('rejects an expired token', async () => {
    const old = Date.now() - 40 * 24 * 3600 * 1000;
    const token = await createSession('hadi@example.com', SECRET, old);
    expect(await verifySession(token, SECRET, 'hadi@example.com')).toBeNull();
  });

  it('rejects when no email or secret is configured', async () => {
    const token = await createSession('hadi@example.com', SECRET);
    expect(await verifySession(token, SECRET, '')).toBeNull();
    expect(await verifySession(undefined, SECRET, 'hadi@example.com')).toBeNull();
    expect(await verifySession('', SECRET, 'hadi@example.com')).toBeNull();
  });
});

describe('GitHub email allowlist', () => {
  it('allows only a verified email equal to ALLOWED_EMAIL', () => {
    const emails = [
      { email: 'hadi@example.com', verified: false, primary: true },
      { email: 'other@example.com', verified: true, primary: false },
    ];
    expect(emailIsAllowed(emails, 'hadi@example.com')).toBe(false);
    emails[0].verified = true;
    expect(emailIsAllowed(emails, 'HADI@example.com')).toBe(true);
    expect(emailIsAllowed(emails, '')).toBe(false);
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
