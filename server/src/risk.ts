import type {
  AppFacts,
  DeviceFacts,
  InstallSource,
  Label,
  VtRow,
} from './types';

export const PLAY_STORE_INSTALLERS = ['com.android.vending'];

const INSTALLER_NAMES: Record<string, string> = {
  'com.android.vending': 'Google Play Store',
  'com.heytap.market': 'OPPO App Market',
  'com.oppo.market': 'OPPO App Market',
  'com.google.android.packageinstaller': 'package installer',
  'com.android.packageinstaller': 'package installer',
  'com.coloros.securityguard': 'ColorOS Security',
  'com.android.vending.installer': 'Google Play Store',
};

export function normalizeInstallSource(
  isSystem: boolean,
  installer: string | null,
): InstallSource {
  if (isSystem) return 'system';
  if (installer && PLAY_STORE_INSTALLERS.includes(installer)) return 'play';
  return 'other';
}

export function describeInstaller(installer: string | null): string {
  if (!installer) return 'unknown source';
  return INSTALLER_NAMES[installer] ?? installer;
}

export interface Verdict {
  label: Label;
  /** Simple-English reason, always shown next to the label. */
  reason: string;
  /** Each risk sign on its own, for the phone and for the UI. */
  signs: string[];
  trusted: boolean;
}

/**
 * Combine VirusTotal data and on-device risk signs into one of three labels.
 *
 * Dangerous: VirusTotal calls it malicious, or it is installed from outside
 * the Play Store and can read/send SMS, use accessibility, or is a device admin.
 * Check: any other risk sign (or VirusTotal has not checked it yet).
 * No known problem: VirusTotal found nothing and there are no risk signs.
 */
export function classifyApp(
  app: AppFacts,
  vt: VtRow | null,
  vtConfigured: boolean,
  trusted: boolean,
): Verdict {
  const signs: string[] = [];
  let dangerous = false;

  if (vt && vt.status === 'found') {
    if (vt.malicious > 0) {
      dangerous = true;
      signs.push(
        `VirusTotal: ${vt.malicious} of ${vt.total} security engines flag this app as malicious.`,
      );
    }
    if (vt.suspicious > 0) {
      signs.push(
        `VirusTotal: ${vt.suspicious} of ${vt.total} security engines flag this app as suspicious.`,
      );
    }
  } else if (vt && vt.status === 'not_found') {
    signs.push('VirusTotal has no record of this app file, so it was not checked.');
  } else if (vt && vt.status === 'error') {
    signs.push('The VirusTotal check failed. MyGuard will not try again for this file.');
  } else if (!vtConfigured) {
    signs.push('VirusTotal is not set up on the server, so this app was not checked.');
  } else {
    signs.push('The VirusTotal check is in the queue. The result comes later.');
  }

  const sideloaded = app.installSource === 'other';
  if (sideloaded) {
    signs.push(
      `Installed from outside the Play Store (${describeInstaller(app.installer)}).`,
    );
  }
  if (app.sms) {
    signs.push('Can read or send SMS messages.');
  }
  if (app.accessibility) {
    signs.push('Has accessibility access. It can read the screen and act for you.');
  }
  if (app.deviceAdmin) {
    signs.push('Has device admin access. It can lock or erase the phone.');
  }
  if (app.notificationListener) {
    signs.push('Can read all notifications.');
  }
  if (app.overlay) {
    signs.push('Can draw over other apps (overlay).');
  }

  if (sideloaded && (app.sms || app.accessibility || app.deviceAdmin)) {
    dangerous = true;
  }

  const trustedNote = trusted
    ? ' You marked this app as trusted, so it will not send a notification.'
    : '';

  if (dangerous) {
    return { label: 'dangerous', reason: signs.join(' ') + trustedNote, signs, trusted };
  }
  if (signs.length > 0) {
    return { label: 'check', reason: signs.join(' ') + trustedNote, signs, trusted };
  }

  // No risk signs. Only say "No known problem" when VirusTotal really checked it.
  const vtText =
    vt && vt.status === 'found'
      ? `VirusTotal found no problems in ${vt.total} security engines.`
      : '';
  const sourceText =
    app.installSource === 'system'
      ? 'Pre-installed system app.'
      : 'Installed from the Play Store.';
  return {
    label: 'ok',
    reason: `${vtText} ${sourceText} No risky access.${trustedNote}`.trim(),
    signs,
    trusted,
  };
}

export interface DeviceWarning {
  code: string;
  text: string;
}

export interface DeviceReport {
  warnings: DeviceWarning[];
  notes: string[];
  /** True when every check could be done and all passed. */
  allClear: boolean;
}

export const PATCH_MAX_AGE_DAYS = 90;

/** Turn raw device facts into simple-English warnings. */
export function deviceReport(device: DeviceFacts, now: number): DeviceReport {
  const warnings: DeviceWarning[] = [];
  const notes: string[] = [];

  if (device.screenLock === false) {
    warnings.push({
      code: 'no_screen_lock',
      text: 'No screen lock is set. Anyone who has the phone can open it.',
    });
  } else if (device.screenLock !== true) {
    notes.push('MyGuard could not read the screen lock setting on this phone.');
  }

  if (device.usbDebugging === true) {
    warnings.push({
      code: 'usb_debugging',
      text: 'USB debugging is on. A computer that is connected can send commands to the phone.',
    });
  } else if (device.usbDebugging !== false) {
    notes.push('MyGuard could not read the USB debugging setting on this phone.');
  }

  const patch = device.securityPatch;
  const patchTime = patch ? Date.parse(`${patch}T00:00:00Z`) : NaN;
  if (!patch || Number.isNaN(patchTime)) {
    warnings.push({
      code: 'unknown_patch',
      text: 'MyGuard could not read the security patch date.',
    });
  } else {
    const ageDays = Math.floor((now - patchTime) / 86_400_000);
    if (ageDays > PATCH_MAX_AGE_DAYS) {
      warnings.push({
        code: 'old_patch',
        text: `The security patch is from ${patch}. It is more than ${PATCH_MAX_AGE_DAYS} days old. Install the latest system update.`,
      });
    }
  }

  if (device.privateDns === 'off') {
    warnings.push({
      code: 'private_dns_off',
      text: 'Private DNS is off. Turn on "Automatic" or a provider in Settings.',
    });
  } else if (device.privateDns == null) {
    notes.push('MyGuard could not read the Private DNS setting on this phone.');
  }

  if (Array.isArray(device.userCerts)) {
    if (device.userCerts.length > 0) {
      warnings.push({
        code: 'user_certs',
        text: `There are ${device.userCerts.length} added user certificates. Apps can trust them.`,
      });
    }
  } else {
    notes.push(
      'Added user certificates: Android does not let an app read this list. Check it by hand: Settings > Security & privacy > More security settings > Encryption & credentials > Trusted credentials > User tab.',
    );
  }

  return { warnings, notes, allClear: warnings.length === 0 };
}
