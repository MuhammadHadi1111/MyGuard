export interface Env {
  DB: D1Database;
  /** First admin email. Default: workforme903@gmail.com */
  ALLOWED_EMAIL?: string;
  /** Second admin email. Default: muhammadfha86@gmail.com */
  ALLOWED_EMAIL_2?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** Secret used to sign login and session cookies. */
  SESSION_SECRET?: string;
  /** VirusTotal API key. Server only. Never sent to the phone. */
  VT_API_KEY?: string;
  /** Optional override of the daily VirusTotal request cap (default 480). */
  VT_DAILY_CAP?: string;
  /** Optional chat model keys (server only). */
  GROQ_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

/** The app version that the server knows about. Older apps get an "update" hint. */
export const LATEST_APP_VERSION = '1.2';

export type Label = 'ok' | 'check' | 'dangerous';
export type InstallSource = 'play' | 'system' | 'other';

/** What the phone itself reports about MyGuard and the permissions it has. */
export interface DeviceHealth {
  exactAlarm?: boolean | null;
  notifications?: boolean | null;
  batteryOk?: boolean | null;
  scanAlarmSet?: boolean | null;
}

export interface DeviceFacts {
  model?: string;
  manufacturer?: string;
  android?: string;
  sdk?: number;
  securityPatch?: string | null;
  screenLock?: boolean | null;
  usbDebugging?: boolean | null;
  privateDns?: string | null;
  /** The phone cannot read user certificates without root/ADB. It sends 'unavailable'. */
  userCerts?: 'unavailable' | string[] | null;
  appVersion?: string;
  health?: DeviceHealth;
}

export interface AppFacts {
  package: string;
  label: string;
  versionName: string;
  versionCode: number;
  sha256: string | null;
  isSystem: boolean;
  installer: string | null;
  installSource: InstallSource;
  firstInstall: number;
  lastUpdate: number;
  permissions: string[];
  sms: boolean;
  accessibility: boolean;
  deviceAdmin: boolean;
  notificationListener: boolean;
  overlay: boolean;
  hidden: boolean;
}

export interface VtRow {
  sha256: string;
  status: 'found' | 'not_found' | 'error';
  malicious: number;
  suspicious: number;
  undetected: number;
  harmless: number;
  total: number;
  fetched_at: number;
  error: string | null;
}

export interface ScanPayload {
  protocol: number;
  full: boolean;
  changed: number;
  device: DeviceFacts;
  apps: unknown[];
}
