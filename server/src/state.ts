import { getVersion, bumpVersion } from './db';
import { getMeta } from './accounts';
import { classifyApp, deviceReport, normalizeInstallSource } from './risk';
import type {
  AppFacts,
  DeviceFacts,
  DeviceHealth,
  Env,
  InstallSource,
  Label,
  VtRow,
} from './types';
import { enqueueVtHashes } from './virustotal';

const PKG_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const SHA_RE = /^[a-f0-9]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class PayloadError extends Error {}

interface ParsedScan {
  full: boolean;
  changed: number;
  device: DeviceFacts;
  apps: AppFacts[];
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function optString(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

function optBool(v: unknown): boolean | null {
  return typeof v === 'boolean' ? v : null;
}

function intish(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

/** Validate and normalize the scan body that the phone sends. */
export function parseScanPayload(raw: unknown): ParsedScan {
  if (!isObj(raw)) throw new PayloadError('Body must be a JSON object.');
  if (raw.protocol !== 1) throw new PayloadError('Unsupported protocol. Expected 1.');
  const full = raw.full === true;
  const changed = intish(raw.changed);

  if (!isObj(raw.device)) throw new PayloadError('device must be an object.');
  const d = raw.device;
  const privateDnsRaw = optString(d.privateDns, 40);
  const userCertsRaw = d.userCerts;
  let health: DeviceHealth | undefined;
  if (isObj(d.health)) {
    health = {
      exactAlarm: optBool(d.health.exactAlarm),
      notifications: optBool(d.health.notifications),
      batteryOk: optBool(d.health.batteryOk),
      scanAlarmSet: optBool(d.health.scanAlarmSet),
    };
  }
  const device: DeviceFacts = {
    model: optString(d.model, 100) ?? undefined,
    manufacturer: optString(d.manufacturer, 100) ?? undefined,
    android: optString(d.android, 30) ?? undefined,
    sdk: typeof d.sdk === 'number' && Number.isFinite(d.sdk) ? Math.floor(d.sdk) : undefined,
    securityPatch:
      typeof d.securityPatch === 'string' && DATE_RE.test(d.securityPatch)
        ? d.securityPatch
        : null,
    screenLock: optBool(d.screenLock),
    usbDebugging: optBool(d.usbDebugging),
    privateDns: privateDnsRaw,
    userCerts: Array.isArray(userCertsRaw)
      ? userCertsRaw.filter((c): c is string => typeof c === 'string').slice(0, 100)
      : 'unavailable',
    appVersion: optString(d.appVersion, 20) ?? undefined,
    health,
  };

  if (!Array.isArray(raw.apps)) throw new PayloadError('apps must be an array.');
  if (raw.apps.length > 3000) throw new PayloadError('Too many apps in one scan.');
  if (raw.apps.length === 0) throw new PayloadError('The scan has no apps.');

  const apps: AppFacts[] = [];
  const seen = new Set<string>();
  for (const item of raw.apps) {
    if (!isObj(item)) throw new PayloadError('Each app must be an object.');
    const pkg = item.package;
    if (typeof pkg !== 'string' || !PKG_RE.test(pkg) || pkg.length > 200) {
      throw new PayloadError('Invalid package name in apps.');
    }
    if (seen.has(pkg)) throw new PayloadError(`Duplicate package: ${pkg}`);
    seen.add(pkg);

    const shaRaw = item.sha256;
    let sha256: string | null = null;
    if (shaRaw !== null && shaRaw !== undefined) {
      if (typeof shaRaw !== 'string' || !SHA_RE.test(shaRaw.toLowerCase())) {
        throw new PayloadError(`Invalid sha256 for ${pkg}.`);
      }
      sha256 = shaRaw.toLowerCase();
    }

    const isSystem = item.system === true;
    const installer = optString(item.installer, 200);
    const perms = Array.isArray(item.permissions)
      ? item.permissions
          .filter((p): p is string => typeof p === 'string' && p.length <= 120)
          .slice(0, 200)
      : [];

    apps.push({
      package: pkg,
      label: optString(item.label, 200) ?? pkg,
      versionName: optString(item.versionName, 100) ?? '',
      versionCode: intish(item.versionCode),
      sha256,
      isSystem,
      installer,
      installSource: normalizeInstallSource(isSystem, installer),
      firstInstall: intish(item.firstInstall),
      lastUpdate: intish(item.lastUpdate),
      permissions: perms,
      sms: item.sms === true,
      accessibility: item.accessibility === true,
      deviceAdmin: item.deviceAdmin === true,
      notificationListener: item.notificationListener === true,
      overlay: item.overlay === true,
      hidden: item.hidden === true,
    });
  }

  return { full, changed, device, apps };
}

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------

export type VtState = 'found' | 'not_found' | 'error' | 'queued' | 'unconfigured' | 'no_hash';

export interface VerdictApp {
  package: string;
  name: string;
  label: Label;
  reason: string;
  signs: string[];
  trusted: boolean;
  versionName: string;
  system: boolean;
  installSource: InstallSource;
  installer: string | null;
  sms: boolean;
  accessibility: boolean;
  deviceAdmin: boolean;
  notificationListener: boolean;
  overlay: boolean;
  vtState: VtState;
  malicious: number;
  suspicious: number;
  vtTotal: number;
  hashShort: string | null;
}

export interface AlertApp {
  package: string;
  name: string;
  reason: string;
  system: boolean;
}

interface AppJoinRow {
  package: string;
  label: string;
  version_name: string;
  version_code: number;
  sha256: string | null;
  is_system: number;
  installer: string | null;
  install_source: string;
  first_install: number;
  last_update: number;
  permissions: string;
  sms: number;
  accessibility: number;
  device_admin: number;
  notification_listener: number;
  overlay: number;
  hidden: number;
  trusted: number;
  vt_status: string | null;
  vt_malicious: number | null;
  vt_suspicious: number | null;
  vt_undetected: number | null;
  vt_harmless: number | null;
  vt_total: number | null;
  vt_fetched_at: number | null;
  vt_error: string | null;
}

export interface VerdictSet {
  apps: VerdictApp[];
  counts: { dangerous: number; check: number; ok: number; trusted: number; total: number; pendingVt: number };
  alerts: AlertApp[];
  hiddenCount: number;
}

const LABEL_ORDER: Record<Label, number> = { dangerous: 0, check: 1, ok: 2 };

export function isVtConfigured(env: Env): boolean {
  return Boolean(env.VT_API_KEY && env.VT_API_KEY.trim());
}

/**
 * Load the app list for one device. Hidden apps are left out of the list,
 * the counts and the alerts in one place, so they cannot leak elsewhere.
 * `includeRemoved` is used by the history detail (it still skips hidden apps).
 */
export async function loadVerdicts(
  env: Env,
  deviceId: number,
  vtConfigured: boolean,
  includeRemoved = false,
): Promise<VerdictSet> {
  const rows = await env.DB.prepare(
    `SELECT a.package, a.label, a.version_name, a.version_code, a.sha256, a.is_system, a.installer,
            a.install_source, a.first_install, a.last_update, a.permissions, a.sms, a.accessibility,
            a.device_admin, a.notification_listener, a.overlay, a.hidden, a.trusted,
            v.status AS vt_status, v.malicious AS vt_malicious, v.suspicious AS vt_suspicious,
            v.undetected AS vt_undetected, v.harmless AS vt_harmless, v.total AS vt_total,
            v.fetched_at AS vt_fetched_at, v.error AS vt_error
     FROM apps a LEFT JOIN vt_cache v ON v.sha256 = a.sha256
     WHERE a.device_id = ?1 AND a.hidden = 0 AND ${includeRemoved ? '1 = 1' : 'a.removed = 0'}`,
  )
    .bind(deviceId)
    .all<AppJoinRow>();

  const apps: VerdictApp[] = [];
  const counts = { dangerous: 0, check: 0, ok: 0, trusted: 0, total: 0, pendingVt: 0 };
  const alerts: AlertApp[] = [];

  for (const r of rows.results ?? []) {
    let perms: string[] = [];
    try {
      const p = JSON.parse(r.permissions);
      if (Array.isArray(p)) perms = p.filter((x): x is string => typeof x === 'string');
    } catch {
      perms = [];
    }
    const facts: AppFacts = {
      package: r.package,
      label: r.label,
      versionName: r.version_name,
      versionCode: r.version_code,
      sha256: r.sha256,
      isSystem: r.is_system === 1,
      installer: r.installer,
      installSource: (r.install_source as InstallSource) || 'other',
      firstInstall: r.first_install,
      lastUpdate: r.last_update,
      permissions: perms,
      sms: r.sms === 1,
      accessibility: r.accessibility === 1,
      deviceAdmin: r.device_admin === 1,
      notificationListener: r.notification_listener === 1,
      overlay: r.overlay === 1,
      hidden: false,
    };
    const vt: VtRow | null =
      r.vt_status === 'found' || r.vt_status === 'not_found' || r.vt_status === 'error'
        ? {
            sha256: r.sha256 ?? '',
            status: r.vt_status,
            malicious: r.vt_malicious ?? 0,
            suspicious: r.vt_suspicious ?? 0,
            undetected: r.vt_undetected ?? 0,
            harmless: r.vt_harmless ?? 0,
            total: r.vt_total ?? 0,
            fetched_at: r.vt_fetched_at ?? 0,
            error: r.vt_error,
          }
        : null;

    const trusted = r.trusted === 1;
    const verdict = classifyApp(facts, vt, vtConfigured, trusted);

    let vtState: VtState;
    if (vt) vtState = vt.status;
    else if (!facts.sha256) vtState = 'no_hash';
    else if (!vtConfigured) vtState = 'unconfigured';
    else vtState = 'queued';

    apps.push({
      package: facts.package,
      name: facts.label,
      label: verdict.label,
      reason: verdict.reason,
      signs: verdict.signs,
      trusted,
      versionName: facts.versionName,
      system: facts.isSystem,
      installSource: facts.installSource,
      installer: facts.installer,
      sms: facts.sms,
      accessibility: facts.accessibility,
      deviceAdmin: facts.deviceAdmin,
      notificationListener: facts.notificationListener,
      overlay: facts.overlay,
      vtState,
      malicious: vt?.malicious ?? 0,
      suspicious: vt?.suspicious ?? 0,
      vtTotal: vt?.total ?? 0,
      hashShort: facts.sha256 ? facts.sha256.slice(0, 12) : null,
    });

    counts[verdict.label]++;
    counts.total++;
    if (trusted) counts.trusted++;
    if (vtState === 'queued') counts.pendingVt++;
    if (verdict.label === 'dangerous' && !trusted) {
      alerts.push({
        package: facts.package,
        name: facts.label,
        reason: verdict.reason,
        system: facts.isSystem,
      });
    }
  }

  apps.sort(
    (a, b) =>
      LABEL_ORDER[a.label] - LABEL_ORDER[b.label] ||
      Number(a.trusted) - Number(b.trusted) ||
      a.name.localeCompare(b.name) ||
      a.package.localeCompare(b.package),
  );
  alerts.sort((a, b) => a.package.localeCompare(b.package));

  const hidden = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM apps WHERE device_id = ? AND hidden = 1 AND removed = 0',
  )
    .bind(deviceId)
    .first<{ n: number }>();

  return { apps, counts, alerts, hiddenCount: hidden?.n ?? 0 };
}

/** Apps that are "Dangerous" and not trusted (and not hidden). Used for phone notifications. */
export async function loadAlerts(
  env: Env,
  deviceId: number,
): Promise<{ alerts: AlertApp[]; pendingVt: number; version: number; hiddenCount: number }> {
  const set = await loadVerdicts(env, deviceId, isVtConfigured(env));
  const version = await getVersion(env.DB);
  return { alerts: set.alerts, pendingVt: set.counts.pendingVt, version, hiddenCount: set.hiddenCount };
}

// ---------------------------------------------------------------------------
// Scan changes ("What changed")
// ---------------------------------------------------------------------------

export interface ScanChange {
  type: 'added' | 'removed' | 'updated' | 'label';
  package: string;
  name: string;
  from?: string;
  to?: string;
}

interface PrevRow {
  package: string;
  label: string;
  version_code: number;
  sha256: string | null;
  removed: number;
  hidden: number;
}

// ---------------------------------------------------------------------------
// Receive a scan
// ---------------------------------------------------------------------------

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface ReceiveResult {
  ok: true;
  scanId: number;
  version: number;
  counts: VerdictSet['counts'];
  alerts: AlertApp[];
  pendingVt: number;
  vtConfigured: boolean;
  changes: ScanChange[];
  hiddenCount: number;
}

export async function receiveScan(
  env: Env,
  deviceId: number,
  raw: unknown,
  now: number,
): Promise<ReceiveResult> {
  const db = env.DB;
  const parsed = parseScanPayload(raw);
  const vtConfigured = isVtConfigured(env);

  const before = await db
    .prepare('SELECT package, label, version_code, sha256, removed, hidden FROM apps WHERE device_id = ?')
    .bind(deviceId)
    .all<PrevRow>();
  const prev = new Map((before.results ?? []).map((r) => [r.package, r]));
  const prevLabels = new Map(
    (await loadVerdicts(env, deviceId, vtConfigured)).apps.map((a) => [a.package, a.label as string]),
  );

  for (const app of parsed.apps) {
    if (!app.sha256) app.sha256 = prev.get(app.package)?.sha256 ?? null;
  }

  const visibleCount = parsed.apps.filter((a) => !a.hidden).length;
  const scanRes = await db
    .prepare(
      'INSERT INTO scans (device_id, received_at, full, changed, app_count, device_json) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(deviceId, now, parsed.full ? 1 : 0, parsed.changed, visibleCount, JSON.stringify(parsed.device))
    .run();
  const scanId = Number(scanRes.meta.last_row_id);

  const rows = parsed.apps.map((a) => ({
    package: a.package,
    label: a.label,
    version_name: a.versionName,
    version_code: a.versionCode,
    sha256: a.sha256,
    is_system: a.isSystem ? 1 : 0,
    installer: a.installer,
    install_source: a.installSource,
    first_install: a.firstInstall,
    last_update: a.lastUpdate,
    permissions: JSON.stringify(a.permissions),
    sms: a.sms ? 1 : 0,
    accessibility: a.accessibility ? 1 : 0,
    device_admin: a.deviceAdmin ? 1 : 0,
    notification_listener: a.notificationListener ? 1 : 0,
    overlay: a.overlay ? 1 : 0,
    hidden: a.hidden ? 1 : 0,
  }));

  const upsertSql = `
    INSERT INTO apps (device_id, package, label, version_name, version_code, sha256, is_system, installer,
                      install_source, first_install, last_update, permissions, sms, accessibility,
                      device_admin, notification_listener, overlay, hidden, removed, first_seen_at,
                      last_seen_at, last_scan_id)
    SELECT ?4, json_extract(j.value, '$.package'), json_extract(j.value, '$.label'),
           json_extract(j.value, '$.version_name'), json_extract(j.value, '$.version_code'),
           json_extract(j.value, '$.sha256'), json_extract(j.value, '$.is_system'),
           json_extract(j.value, '$.installer'), json_extract(j.value, '$.install_source'),
           json_extract(j.value, '$.first_install'), json_extract(j.value, '$.last_update'),
           json_extract(j.value, '$.permissions'), json_extract(j.value, '$.sms'),
           json_extract(j.value, '$.accessibility'), json_extract(j.value, '$.device_admin'),
           json_extract(j.value, '$.notification_listener'), json_extract(j.value, '$.overlay'),
           json_extract(j.value, '$.hidden'), 0, ?2, ?2, ?3
    FROM json_each(?1) AS j
    WHERE true
    ON CONFLICT(device_id, package) DO UPDATE SET
      label = excluded.label,
      version_name = excluded.version_name,
      version_code = excluded.version_code,
      sha256 = COALESCE(excluded.sha256, apps.sha256),
      is_system = excluded.is_system,
      installer = excluded.installer,
      install_source = excluded.install_source,
      first_install = excluded.first_install,
      last_update = excluded.last_update,
      permissions = excluded.permissions,
      sms = excluded.sms,
      accessibility = excluded.accessibility,
      device_admin = excluded.device_admin,
      notification_listener = excluded.notification_listener,
      overlay = excluded.overlay,
      hidden = excluded.hidden,
      removed = 0,
      last_seen_at = excluded.last_seen_at,
      last_scan_id = excluded.last_scan_id`;

  for (const part of chunk(rows, 100)) {
    await db.prepare(upsertSql).bind(JSON.stringify(part), now, scanId, deviceId).run();
  }

  await db
    .prepare('UPDATE apps SET removed = 1 WHERE device_id = ? AND removed = 0 AND (last_scan_id IS NULL OR last_scan_id != ?)')
    .bind(deviceId, scanId)
    .run();

  await db
    .prepare('INSERT OR IGNORE INTO scan_apps (scan_id, package) SELECT ?1, value FROM json_each(?2)')
    .bind(scanId, JSON.stringify(parsed.apps.map((a) => a.package)))
    .run();

  const hashes = parsed.apps.map((a) => a.sha256).filter((h): h is string => !!h);
  await enqueueVtHashes(db, hashes, now);

  await db
    .prepare(
      `UPDATE devices SET last_seen_at = ?1, last_scan_at = ?1, app_version = ?2, health_json = ?3, device_json = ?4
       WHERE id = ?5`,
    )
    .bind(
      now,
      parsed.device.appVersion ?? null,
      JSON.stringify(parsed.device.health ?? {}),
      JSON.stringify(parsed.device),
      deviceId,
    )
    .run();

  const verdicts = await loadVerdicts(env, deviceId, vtConfigured);

  // "What changed": new apps, removed apps, updated apps, label changes. Hidden apps are skipped.
  const changes: ScanChange[] = [];
  const newLabels = new Map(verdicts.apps.map((a) => [a.package, a.label as string]));
  for (const a of parsed.apps) {
    if (a.hidden) continue;
    const old = prev.get(a.package);
    if (old && old.hidden === 1) continue;
    if (!old || old.removed === 1) {
      changes.push({ type: 'added', package: a.package, name: a.label, to: newLabels.get(a.package) });
      continue;
    }
    if ((old.sha256 ?? '') !== (a.sha256 ?? '') || old.version_code !== a.versionCode) {
      changes.push({
        type: 'updated',
        package: a.package,
        name: a.label,
        from: old.label || a.package,
        to: a.label,
      });
    }
    const was = prevLabels.get(a.package);
    const nowLabel = newLabels.get(a.package);
    if (was && nowLabel && was !== nowLabel) {
      changes.push({ type: 'label', package: a.package, name: a.label, from: was, to: nowLabel });
    }
  }
  const current = new Set(parsed.apps.map((a) => a.package));
  for (const old of prev.values()) {
    if (old.removed === 0 && old.hidden === 0 && !current.has(old.package)) {
      changes.push({ type: 'removed', package: old.package, name: old.label || old.package });
    }
  }

  await db
    .prepare('UPDATE scans SET dangerous_n = ?, check_n = ?, ok_n = ?, pending_n = ?, changes_json = ? WHERE id = ?')
    .bind(
      verdicts.counts.dangerous,
      verdicts.counts.check,
      verdicts.counts.ok,
      verdicts.counts.pendingVt,
      JSON.stringify(changes).slice(0, 8000),
      scanId,
    )
    .run();
  await bumpVersion(db);

  return {
    ok: true,
    scanId,
    version: await getVersion(db),
    counts: verdicts.counts,
    alerts: verdicts.alerts,
    pendingVt: verdicts.counts.pendingVt,
    vtConfigured,
    changes,
    hiddenCount: verdicts.hiddenCount,
  };
}

// ---------------------------------------------------------------------------
// Full state for the web page (one device, scoped by the caller)
// ---------------------------------------------------------------------------

export interface StateHistoryItem {
  id: number;
  deviceId: number;
  receivedAt: number;
  full: boolean;
  changed: number;
  appCount: number;
  dangerous: number;
  check: number;
  ok: number;
  pending: number;
}

export async function loadState(env: Env, deviceId: number | null, now: number) {
  const db = env.DB;
  const version = await getVersion(db);
  const vtConfigured = isVtConfigured(env);

  const metaRows = await db.prepare('SELECT key, value FROM meta').all<{ key: string; value: string }>();
  const meta = new Map((metaRows.results ?? []).map((r) => [r.key, r.value]));

  const verdicts: VerdictSet = deviceId
    ? await loadVerdicts(env, deviceId, vtConfigured)
    : { apps: [], counts: { dangerous: 0, check: 0, ok: 0, trusted: 0, total: 0, pendingVt: 0 }, alerts: [], hiddenCount: 0 };

  const scan = deviceId
    ? await db
        .prepare(
          'SELECT id, received_at, full, changed, app_count, device_json, changes_json FROM scans WHERE device_id = ? ORDER BY id DESC LIMIT 1',
        )
        .bind(deviceId)
        .first<{
          id: number;
          received_at: number;
          full: number;
          changed: number;
          app_count: number;
          device_json: string;
          changes_json: string;
        }>()
    : null;

  let device: DeviceFacts = {};
  if (scan) {
    try {
      device = JSON.parse(scan.device_json) as DeviceFacts;
    } catch {
      device = {};
    }
  }
  const report = scan
    ? deviceReport(device, now)
    : { warnings: [], notes: ['No scan has arrived yet for this device.'], allClear: false };

  const historyRows = deviceId
    ? await db
        .prepare(
          'SELECT id, device_id, received_at, full, changed, app_count, dangerous_n, check_n, ok_n, pending_n FROM scans WHERE device_id = ? ORDER BY id DESC LIMIT 30',
        )
        .bind(deviceId)
        .all<{
          id: number;
          device_id: number;
          received_at: number;
          full: number;
          changed: number;
          app_count: number;
          dangerous_n: number;
          check_n: number;
          ok_n: number;
          pending_n: number;
        }>()
    : { results: [] };
  const history: StateHistoryItem[] = (historyRows.results ?? []).map((h) => ({
    id: h.id,
    deviceId: h.device_id,
    receivedAt: h.received_at,
    full: h.full === 1,
    changed: h.changed,
    appCount: h.app_count,
    dangerous: h.dangerous_n,
    check: h.check_n,
    ok: h.ok_n,
    pending: h.pending_n,
  }));

  let changes: ScanChange[] = [];
  if (scan?.changes_json) {
    try {
      const parsed = JSON.parse(scan.changes_json);
      if (Array.isArray(parsed)) changes = parsed as ScanChange[];
    } catch {
      changes = [];
    }
  }

  const queueRow = await db
    .prepare("SELECT COUNT(*) AS n FROM vt_queue WHERE status = 'pending'")
    .first<{ n: number }>();
  const cacheRow = await db.prepare('SELECT COUNT(*) AS n FROM vt_cache').first<{ n: number }>();
  const dayStart = now - (now % 86_400_000);
  const dayRow = await db
    .prepare('SELECT COUNT(*) AS n FROM vt_requests WHERE ts >= ?')
    .bind(dayStart)
    .first<{ n: number }>();

  const hiddenPkgs = deviceId
    ? await db
        .prepare('SELECT package FROM apps WHERE device_id = ? AND hidden = 1 AND removed = 0 ORDER BY package')
        .bind(deviceId)
        .all<{ package: string }>()
    : { results: [] };

  return {
    version,
    now,
    vt: {
      configured: vtConfigured,
      pending: queueRow?.n ?? 0,
      cached: cacheRow?.n ?? 0,
      pauseUntil: Number(meta.get('vt_pause_until') ?? 0) || null,
      lastError: meta.get('vt_last_error') ?? null,
      dailyRequests: dayRow?.n ?? 0,
      dailyCap: Number(env.VT_DAILY_CAP) > 0 ? Number(env.VT_DAILY_CAP) : 480,
    },
    deviceKey: { set: false, setAt: null as number | null },
    latestScan: scan
      ? {
          id: scan.id,
          receivedAt: scan.received_at,
          full: scan.full === 1,
          changed: scan.changed,
          appCount: scan.app_count,
          device: {
            model: device.model ?? null,
            manufacturer: device.manufacturer ?? null,
            android: device.android ?? null,
            sdk: device.sdk ?? null,
            securityPatch: device.securityPatch ?? null,
            appVersion: device.appVersion ?? null,
          },
        }
      : null,
    deviceWarnings: report.warnings,
    deviceNotes: report.notes,
    counts: verdicts.counts,
    apps: verdicts.apps,
    hiddenCount: verdicts.hiddenCount,
    hiddenPackages: (hiddenPkgs.results ?? []).map((r) => r.package),
    history,
    latestChanges: changes,
  };
}

export async function getScanDetail(env: Env, deviceId: number, scanId: number) {
  const db = env.DB;
  const scan = await db
    .prepare(
      'SELECT id, device_id, received_at, full, changed, app_count, dangerous_n, check_n, ok_n, pending_n FROM scans WHERE id = ? AND device_id = ?',
    )
    .bind(scanId, deviceId)
    .first<{
      id: number;
      device_id: number;
      received_at: number;
      full: number;
      changed: number;
      app_count: number;
      dangerous_n: number;
      check_n: number;
      ok_n: number;
      pending_n: number;
    }>();
  if (!scan) return null;
  const packages = await db
    .prepare('SELECT package FROM scan_apps WHERE scan_id = ?')
    .bind(scanId)
    .all<{ package: string }>();
  const set = await loadVerdicts(env, deviceId, isVtConfigured(env), true);
  const wanted = new Set((packages.results ?? []).map((p) => p.package));
  const apps = set.apps.filter((a) => wanted.has(a.package));
  return {
    scan: {
      id: scan.id,
      receivedAt: scan.received_at,
      full: scan.full === 1,
      changed: scan.changed,
      appCount: scan.app_count,
      dangerous: scan.dangerous_n,
      check: scan.check_n,
      ok: scan.ok_n,
      pending: scan.pending_n,
    },
    apps,
  };
}
