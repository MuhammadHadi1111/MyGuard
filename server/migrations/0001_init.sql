-- MyGuard database schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at INTEGER NOT NULL,
  full INTEGER NOT NULL DEFAULT 0,
  changed INTEGER NOT NULL DEFAULT 0,
  app_count INTEGER NOT NULL DEFAULT 0,
  dangerous_n INTEGER NOT NULL DEFAULT 0,
  check_n INTEGER NOT NULL DEFAULT 0,
  ok_n INTEGER NOT NULL DEFAULT 0,
  pending_n INTEGER NOT NULL DEFAULT 0,
  device_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_scans_received ON scans(received_at);

-- One row per app. "removed = 1" means the app is no longer installed, but we
-- keep the row so that the trusted flag and history survive a re-install.
CREATE TABLE IF NOT EXISTS apps (
  package TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  version_name TEXT NOT NULL DEFAULT '',
  version_code INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  is_system INTEGER NOT NULL DEFAULT 0,
  installer TEXT,
  install_source TEXT NOT NULL DEFAULT 'other',
  first_install INTEGER NOT NULL DEFAULT 0,
  last_update INTEGER NOT NULL DEFAULT 0,
  permissions TEXT NOT NULL DEFAULT '[]',
  sms INTEGER NOT NULL DEFAULT 0,
  accessibility INTEGER NOT NULL DEFAULT 0,
  device_admin INTEGER NOT NULL DEFAULT 0,
  notification_listener INTEGER NOT NULL DEFAULT 0,
  overlay INTEGER NOT NULL DEFAULT 0,
  removed INTEGER NOT NULL DEFAULT 0,
  trusted INTEGER NOT NULL DEFAULT 0,
  trusted_at INTEGER,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  last_scan_id INTEGER
);

CREATE TABLE IF NOT EXISTS scan_apps (
  scan_id INTEGER NOT NULL,
  package TEXT NOT NULL,
  PRIMARY KEY (scan_id, package)
);
CREATE INDEX IF NOT EXISTS idx_scan_apps_package ON scan_apps(package);

CREATE TABLE IF NOT EXISTS device_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  received_at INTEGER NOT NULL,
  json TEXT NOT NULL
);

-- VirusTotal results, keyed by APK SHA-256. A hash is never queried twice.
CREATE TABLE IF NOT EXISTS vt_cache (
  sha256 TEXT PRIMARY KEY,
  status TEXT NOT NULL, -- 'found' | 'not_found' | 'error'
  malicious INTEGER NOT NULL DEFAULT 0,
  suspicious INTEGER NOT NULL DEFAULT 0,
  undetected INTEGER NOT NULL DEFAULT 0,
  harmless INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL,
  error TEXT
);

-- Queue of hashes that still need a VirusTotal lookup.
CREATE TABLE IF NOT EXISTS vt_queue (
  sha256 TEXT PRIMARY KEY,
  enqueued_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' only; rows are deleted when done
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_vt_queue_next ON vt_queue(status, next_attempt_at, enqueued_at);

-- Timestamps of VirusTotal requests, used to enforce 4 requests per minute
-- and the daily cap.
CREATE TABLE IF NOT EXISTS vt_requests (
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vt_requests_ts ON vt_requests(ts);
