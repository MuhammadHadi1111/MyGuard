-- MyGuard migration 0002: accounts, roles, many devices, hidden apps

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  sess_ver INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  name TEXT NOT NULL DEFAULT '',
  key_hash TEXT UNIQUE,
  is_main INTEGER NOT NULL DEFAULT 0,
  connected INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  last_scan_at INTEGER,
  app_version TEXT,
  health_json TEXT NOT NULL DEFAULT '{}',
  device_json TEXT NOT NULL DEFAULT '{}',
  pairing_hash TEXT,
  pairing_expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_key ON login_attempts(key, ts);

-- apps: keyed by (device_id, package), with a hidden flag
CREATE TABLE apps_v2 (
  device_id INTEGER NOT NULL,
  package TEXT NOT NULL,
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
  hidden INTEGER NOT NULL DEFAULT 0,
  trusted INTEGER NOT NULL DEFAULT 0,
  trusted_at INTEGER,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  last_scan_id INTEGER,
  PRIMARY KEY (device_id, package)
);
INSERT INTO apps_v2 (device_id, package, label, version_name, version_code, sha256, is_system, installer,
  install_source, first_install, last_update, permissions, sms, accessibility, device_admin,
  notification_listener, overlay, removed, hidden, trusted, trusted_at, first_seen_at,
  last_seen_at, last_scan_id)
SELECT 1, package, label, version_name, version_code, sha256, is_system, installer,
  install_source, first_install, last_update, permissions, sms, accessibility, device_admin,
  notification_listener, overlay, removed, 0, trusted, trusted_at, first_seen_at,
  last_seen_at, last_scan_id
FROM apps;
DROP TABLE apps;
ALTER TABLE apps_v2 RENAME TO apps;
CREATE INDEX IF NOT EXISTS idx_apps_device ON apps(device_id, removed);

-- scans: per device, with a "what changed" list
CREATE TABLE scans_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL DEFAULT 1,
  received_at INTEGER NOT NULL,
  full INTEGER NOT NULL DEFAULT 0,
  changed INTEGER NOT NULL DEFAULT 0,
  app_count INTEGER NOT NULL DEFAULT 0,
  dangerous_n INTEGER NOT NULL DEFAULT 0,
  check_n INTEGER NOT NULL DEFAULT 0,
  ok_n INTEGER NOT NULL DEFAULT 0,
  pending_n INTEGER NOT NULL DEFAULT 0,
  device_json TEXT NOT NULL DEFAULT '{}',
  changes_json TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO scans_v2 (id, device_id, received_at, full, changed, app_count, dangerous_n, check_n, ok_n, pending_n, device_json)
SELECT id, 1, received_at, full, changed, app_count, dangerous_n, check_n, ok_n, pending_n, device_json FROM scans;
DROP TABLE scans;
ALTER TABLE scans_v2 RENAME TO scans;
CREATE INDEX IF NOT EXISTS idx_scans_device ON scans(device_id, id);

-- The old single device becomes device 1 ("Main phone") and keeps its key hash.
INSERT INTO devices (user_id, name, key_hash, is_main, connected, created_at, device_json)
SELECT NULL, 'Main phone', (SELECT value FROM meta WHERE key = 'device_key_hash'), 1, 1,
       CAST(strftime('%s', 'now') AS INTEGER) * 1000,
       COALESCE((SELECT json FROM device_status WHERE id = 1), '{}')
WHERE NOT EXISTS (SELECT 1 FROM devices);

DELETE FROM meta WHERE key IN ('device_key_hash', 'device_key_set_at');
DROP TABLE device_status;
