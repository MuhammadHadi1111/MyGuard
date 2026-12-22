import { describe, expect, it } from 'vitest';
import { classifyApp, deviceReport, normalizeInstallSource } from '../src/risk';
import type { AppFacts, VtRow } from '../src/types';

function app(over: Partial<AppFacts> = {}): AppFacts {
  return {
    package: 'com.example.app',
    label: 'Example',
    versionName: '1.0',
    versionCode: 1,
    sha256: 'a'.repeat(64),
    isSystem: false,
    installer: 'com.android.vending',
    installSource: 'play',
    firstInstall: 0,
    lastUpdate: 0,
    permissions: [],
    sms: false,
    accessibility: false,
    deviceAdmin: false,
    notificationListener: false,
    overlay: false,
    ...over,
  };
}

function vt(over: Partial<VtRow> = {}): VtRow {
  return {
    sha256: 'a'.repeat(64),
    status: 'found',
    malicious: 0,
    suspicious: 0,
    undetected: 0,
    harmless: 70,
    total: 70,
    fetched_at: 1,
    error: null,
    ...over,
  };
}

describe('normalizeInstallSource', () => {
  it('marks system apps as system', () => {
    expect(normalizeInstallSource(true, null)).toBe('system');
    expect(normalizeInstallSource(true, 'com.android.vending')).toBe('system');
  });
  it('marks Play Store as play', () => {
    expect(normalizeInstallSource(false, 'com.android.vending')).toBe('play');
  });
  it('marks everything else as other', () => {
    expect(normalizeInstallSource(false, 'com.heytap.market')).toBe('other');
    expect(normalizeInstallSource(false, null)).toBe('other');
  });
});

describe('classifyApp', () => {
  it('clean Play Store app is "No known problem"', () => {
    const v = classifyApp(app(), vt(), true, false);
    expect(v.label).toBe('ok');
    expect(v.reason).toContain('VirusTotal found no problems in 70 security engines');
    expect(v.reason).toContain('Installed from the Play Store');
    expect(v.reason).toContain('No risky access');
  });

  it('VirusTotal malicious is Dangerous', () => {
    const v = classifyApp(app(), vt({ malicious: 3, harmless: 67 }), true, false);
    expect(v.label).toBe('dangerous');
    expect(v.reason).toContain('3 of 70');
    expect(v.reason).toContain('malicious');
  });

  it('VirusTotal suspicious is Check', () => {
    const v = classifyApp(app(), vt({ suspicious: 1, harmless: 69 }), true, false);
    expect(v.label).toBe('check');
    expect(v.reason).toContain('1 of 70');
    expect(v.reason).toContain('suspicious');
  });

  it('sideloaded app with SMS access is Dangerous', () => {
    const v = classifyApp(
      app({ installSource: 'other', installer: null, sms: true }),
      vt(),
      true,
      false,
    );
    expect(v.label).toBe('dangerous');
    expect(v.reason).toContain('outside the Play Store');
    expect(v.reason).toContain('SMS');
  });

  it('sideloaded app with accessibility is Dangerous', () => {
    const v = classifyApp(
      app({ installSource: 'other', installer: 'com.heytap.market', accessibility: true }),
      vt(),
      true,
      false,
    );
    expect(v.label).toBe('dangerous');
    expect(v.reason).toContain('accessibility');
    expect(v.reason).toContain('OPPO App Market');
  });

  it('sideloaded app alone is Check', () => {
    const v = classifyApp(
      app({ installSource: 'other', installer: 'com.heytap.market' }),
      vt(),
      true,
      false,
    );
    expect(v.label).toBe('check');
  });

  it('Play Store app with overlay, notification listener or device admin is Check', () => {
    for (const flags of [
      { overlay: true },
      { notificationListener: true },
      { deviceAdmin: true },
      { sms: true },
      { accessibility: true },
    ]) {
      const v = classifyApp(app(flags), vt(), true, false);
      expect(v.label).toBe('check');
    }
  });

  it('system app with clean result is "No known problem"', () => {
    const v = classifyApp(app({ installSource: 'system', isSystem: true, installer: null }), vt(), true, false);
    expect(v.label).toBe('ok');
    expect(v.reason).toContain('Pre-installed system app');
  });

  it('missing VirusTotal result is Check, never "No known problem"', () => {
    const queued = classifyApp(app(), null, true, false);
    expect(queued.label).toBe('check');
    expect(queued.reason).toContain('queue');

    const off = classifyApp(app(), null, false, false);
    expect(off.label).toBe('check');
    expect(off.reason).toContain('not set up');

    const notFound = classifyApp(app(), vt({ status: 'not_found' }), true, false);
    expect(notFound.label).toBe('check');
    expect(notFound.reason).toContain('no record');

    const failed = classifyApp(app(), vt({ status: 'error' }), true, false);
    expect(failed.label).toBe('check');
    expect(failed.reason).toContain('failed');
  });

  it('sideload + SMS stays Dangerous even without a VirusTotal result', () => {
    const v = classifyApp(app({ installSource: 'other', sms: true }), null, true, false);
    expect(v.label).toBe('dangerous');
  });

  it('trusted flag does not change the label, only adds a note', () => {
    const v = classifyApp(app(), vt({ malicious: 2, harmless: 68 }), true, true);
    expect(v.label).toBe('dangerous');
    expect(v.trusted).toBe(true);
    expect(v.reason).toContain('trusted');
    expect(v.reason).toContain('will not send a notification');
  });
});

describe('deviceReport', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');

  it('clean device has no warnings and reports what it cannot read', () => {
    const r = deviceReport(
      {
        screenLock: true,
        usbDebugging: false,
        securityPatch: '2026-12-01',
        privateDns: 'opportunistic',
        userCerts: 'unavailable',
      },
      now,
    );
    expect(r.warnings).toEqual([]);
    expect(r.allClear).toBe(true);
    expect(r.notes.join(' ')).toContain('user certificates');
  });

  it('reports no screen lock, USB debugging, old patch and Private DNS off', () => {
    const r = deviceReport(
      {
        screenLock: false,
        usbDebugging: true,
        securityPatch: '2026-06-01',
        privateDns: 'off',
        userCerts: 'unavailable',
      },
      now,
    );
    const codes = r.warnings.map((w) => w.code).sort();
    expect(codes).toEqual(['no_screen_lock', 'old_patch', 'private_dns_off', 'usb_debugging']);
    expect(r.allClear).toBe(false);
  });

  it('unknown values become notes, not fake warnings', () => {
    const r = deviceReport(
      {
        screenLock: null,
        usbDebugging: null,
        securityPatch: '2026-12-01',
        privateDns: null,
        userCerts: 'unavailable',
      },
      now,
    );
    expect(r.warnings).toEqual([]);
    expect(r.notes.length).toBeGreaterThanOrEqual(3);
  });

  it('lists added user certificates when the phone can report them', () => {
    const r = deviceReport(
      {
        screenLock: true,
        usbDebugging: false,
        securityPatch: '2026-12-01',
        privateDns: 'hostname',
        userCerts: ['Some CA'],
      },
      now,
    );
    expect(r.warnings.map((w) => w.code)).toEqual(['user_certs']);
  });
});
