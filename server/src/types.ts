export interface Env {
  DB: D1Database;
  /** The only email address that may log in. */
  ALLOWED_EMAIL?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** Secret used to sign the login cookie. */
  SESSION_SECRET?: string;
  /** VirusTotal API key. Server only. Never sent to the phone. */
  VT_API_KEY?: string;
  /** Optional override of the daily VirusTotal request cap (default 480). */
  VT_DAILY_CAP?: string;
}

export type Label = 'ok' | 'check' | 'dangerous';
export type InstallSource = 'play' | 'system' | 'other';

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
